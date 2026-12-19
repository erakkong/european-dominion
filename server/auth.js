const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const usersPath = path.join(__dirname, '../data/users.json');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 10;
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;

// In-memory token store: token -> { user, expiresAt }
const sessions = new Map();

// In-memory login rate limit store: key (ip:username) -> { count, resetAt }
const loginAttempts = new Map();

// In-memory users cache
let usersCache = null;

// Hash password using scrypt + random 16-byte hex salt
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function isHashedPassword(stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split(':');
  return (
    parts.length === 2 &&
    /^[0-9a-f]{32}$/i.test(parts[0]) &&
    /^[0-9a-f]{128}$/i.test(parts[1])
  );
}

// Verify password with timingSafeEqual; transparently supports legacy plaintext passwords
function verifyPassword(stored, candidate) {
  if (typeof stored !== 'string' || typeof candidate !== 'string') {
    return { valid: false, needsUpgrade: false };
  }

  if (isHashedPassword(stored)) {
    const [salt, hashHex] = stored.split(':');
    const derivedBuf = crypto.scryptSync(candidate, salt, 64);
    const storedBuf = Buffer.from(hashHex, 'hex');
    if (derivedBuf.length !== storedBuf.length) {
      return { valid: false, needsUpgrade: false };
    }
    return {
      valid: crypto.timingSafeEqual(derivedBuf, storedBuf),
      needsUpgrade: false
    };
  }

  // Legacy plaintext comparison
  const storedBuf = Buffer.from(stored, 'utf8');
  const candidateBuf = Buffer.from(candidate, 'utf8');
  const valid =
    storedBuf.length === candidateBuf.length &&
    crypto.timingSafeEqual(storedBuf, candidateBuf);
  return { valid, needsUpgrade: valid };
}

function createDefaultAdmin() {
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin-123';
  return {
    id: 'admin_1',
    username: 'admin',
    password: hashPassword(adminPassword),
    role: 'admin',
    nationTag: null,
    createdAt: new Date().toISOString()
  };
}

function writeUsers(users) {
  const dir = path.dirname(usersPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${usersPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(users, null, 2), 'utf8');
  fs.renameSync(tmpPath, usersPath);
  usersCache = users;
}

// Load users from disk once into memory
function loadUsersFromDisk() {
  if (!fs.existsSync(usersPath)) {
    const defaultUsers = [createDefaultAdmin()];
    writeUsers(defaultUsers);
    return defaultUsers;
  }

  try {
    const raw = fs.readFileSync(usersPath, 'utf8');
    const users = JSON.parse(raw);
    if (!Array.isArray(users)) {
      throw new Error('users.json does not contain an array');
    }
    // Ensure admin exists
    const hasAdmin = users.some(u => u && typeof u.username === 'string' && u.username.toLowerCase() === 'admin');
    if (!hasAdmin) {
      users.unshift(createDefaultAdmin());
      writeUsers(users);
    }
    return users;
  } catch (e) {
    console.error('[AUTH] Error reading users.json:', e.message);
    // Never wipe users.json on parse error — back it up first
    const backupPath = `${usersPath}.bak`;
    try {
      fs.copyFileSync(usersPath, backupPath);
      console.error(`[AUTH] Backed up corrupted users.json to ${backupPath}`);
    } catch (backupErr) {
      console.error('[AUTH] Failed to back up users.json:', backupErr.message);
    }
    return [createDefaultAdmin()];
  }
}

// Helper to return cached users (loads once at startup)
function readUsers() {
  if (usersCache === null) {
    usersCache = loadUsersFromDisk();
  }
  return usersCache;
}

// Periodic cleanup of expired sessions and login rate-limit entries
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [token, entry] of sessions.entries()) {
    if (!entry || now >= entry.expiresAt) {
      sessions.delete(token);
    }
  }
  for (const [key, entry] of loginAttempts.entries()) {
    if (!entry || now >= entry.resetAt) {
      loginAttempts.delete(key);
    }
  }
}, CLEANUP_INTERVAL_MS);
if (cleanupTimer.unref) {
  cleanupTimer.unref();
}

// Generate secure random token
function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function getRateLimitKey(username, ip) {
  return `${ip || 'unknown'}:${username.toLowerCase()}`;
}

// Login
function loginUser(username, password, ip = 'unknown') {
  if (!username || typeof username !== 'string' || typeof password !== 'string' || password.length === 0) {
    return { success: false, error: 'Benutzername und Passwort sind erforderlich.' };
  }

  const cleanUsername = username.trim();
  if (!cleanUsername) {
    return { success: false, error: 'Benutzername und Passwort sind erforderlich.' };
  }

  const now = Date.now();
  const rateKey = getRateLimitKey(cleanUsername, ip);
  const attempt = loginAttempts.get(rateKey);
  if (attempt && now < attempt.resetAt && attempt.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return { success: false, error: 'Zu viele fehlgeschlagene Anmeldeversuche. Bitte warte einige Minuten.' };
  }

  const users = readUsers();
  const user = users.find(u => u.username.toLowerCase() === cleanUsername.toLowerCase());
  const verification = user ? verifyPassword(user.password, password) : { valid: false, needsUpgrade: false };

  if (!user || !verification.valid) {
    const current = attempt && now < attempt.resetAt
      ? attempt
      : { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    current.count += 1;
    loginAttempts.set(rateKey, current);
    return { success: false, error: 'Ungültiger Benutzername oder falsches Passwort.' };
  }

  // Clear failed attempts on successful login
  loginAttempts.delete(rateKey);

  // Transparently upgrade legacy plaintext password to scrypt hash
  if (verification.needsUpgrade) {
    user.password = hashPassword(password);
    writeUsers(users);
  }

  const token = generateToken();
  const sessionUser = {
    id: user.id,
    username: user.username,
    role: user.role,
    nationTag: user.nationTag || null
  };
  sessions.set(token, { user: sessionUser, expiresAt: now + SESSION_TTL_MS });

  return {
    success: true,
    token,
    user: sessionUser
  };
}

// Register (1 Nation per User rule!)
function registerUser(username, password, nationTag, nationsList) {
  const cleanUsername = (username || '').trim();
  const rawPassword = typeof password === 'string' ? password : '';

  if (!cleanUsername || cleanUsername.length < 3) {
    return { success: false, error: 'Der Benutzername muss mindestens 3 Zeichen lang sein.' };
  }
  if (!rawPassword || rawPassword.length < 4) {
    return { success: false, error: 'Das Passwort muss mindestens 4 Zeichen lang sein.' };
  }
  if (!nationTag) {
    return { success: false, error: 'Bitte wähle eine Nation für dein Spielerkonto aus.' };
  }

  const users = readUsers();

  // Check username collision
  if (users.some(u => u.username.toLowerCase() === cleanUsername.toLowerCase())) {
    return { success: false, error: `Der Benutzername "${cleanUsername}" ist bereits vergeben.` };
  }

  // Check valid nation
  const nation = nationsList.find(n => n.tag === nationTag);
  if (!nation) {
    return { success: false, error: 'Die ausgewählte Nation existiert nicht.' };
  }

  // Enforce 1 NATION PER USER rule!
  const alreadyClaimed = users.find(u => u.role !== 'admin' && u.nationTag === nationTag);
  if (alreadyClaimed) {
    return {
      success: false,
      error: `Die Nation "${nation.name}" ist bereits von Spieler "${alreadyClaimed.username}" belegt! Wähle eine freie Nation.`
    };
  }

  const newUser = {
    id: `user_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    username: cleanUsername,
    password: hashPassword(rawPassword),
    role: 'player',
    nationTag: nationTag,
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  writeUsers(users);

  const token = generateToken();
  const sessionUser = {
    id: newUser.id,
    username: newUser.username,
    role: newUser.role,
    nationTag: newUser.nationTag
  };
  sessions.set(token, { user: sessionUser, expiresAt: Date.now() + SESSION_TTL_MS });

  return {
    success: true,
    token,
    user: sessionUser
  };
}

// Get claimed nations map: nationTag -> username
function getClaimedNations() {
  const users = readUsers();
  const claimed = {};
  for (const u of users) {
    if (u.role !== 'admin' && u.nationTag) {
      claimed[u.nationTag] = u.username;
    }
  }
  return claimed;
}

// Validate token from request
function getUserFromToken(token) {
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return entry.user;
}

// Logout
function logoutUser(token) {
  if (token) {
    sessions.delete(token);
  }
}

// Admin reassign nation
function adminSetUserNation(targetUsername, newNationTag, nationsList) {
  if (!targetUsername || typeof targetUsername !== 'string') {
    return { success: false, error: 'Ungültiger Benutzername.' };
  }
  const cleanTarget = targetUsername.trim().toLowerCase();
  if (!cleanTarget) {
    return { success: false, error: 'Ungültiger Benutzername.' };
  }

  const users = readUsers();
  const user = users.find(u => u.username.toLowerCase() === cleanTarget);
  if (!user) {
    return { success: false, error: 'Benutzer nicht gefunden.' };
  }

  if (newNationTag) {
    const nation = nationsList.find(n => n.tag === newNationTag);
    if (!nation) {
      return { success: false, error: 'Ungültige Nation.' };
    }
    // Check if taken by another non-admin user
    const takenBy = users.find(u => u.username.toLowerCase() !== cleanTarget && u.role !== 'admin' && u.nationTag === newNationTag);
    if (takenBy) {
      return { success: false, error: `Bereits vergeben an ${takenBy.username}.` };
    }
  }

  user.nationTag = newNationTag;
  writeUsers(users);

  // Update live session if user is logged in
  const now = Date.now();
  for (const [token, entry] of sessions.entries()) {
    if (!entry || now >= entry.expiresAt) {
      sessions.delete(token);
      continue;
    }
    if (entry.user.username.toLowerCase() === cleanTarget) {
      entry.user.nationTag = newNationTag;
    }
  }

  return { success: true, user: { id: user.id, username: user.username, role: user.role, nationTag: user.nationTag } };
}

// Load users once at module startup
usersCache = loadUsersFromDisk();

module.exports = {
  readUsers,
  loginUser,
  registerUser,
  getClaimedNations,
  getUserFromToken,
  logoutUser,
  adminSetUserNation
};
