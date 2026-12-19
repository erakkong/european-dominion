const fs = require('fs');
const path = require('path');

const chatFilePath = path.join(__dirname, '../data/chat_history.json');
const MAX_MESSAGES = 100;
const MESSAGE_COOLDOWN_MS = 600;
const FLUSH_DEBOUNCE_MS = 1000;

// Initial system announcement if empty
const defaultHistory = [
  {
    id: 'system_welcome',
    userId: 'system',
    username: 'Reichskanzlei',
    role: 'system',
    nationTag: null,
    nationName: 'Europäischer Kurier',
    nationColor: 'rgb(245, 158, 11)',
    text: 'Willkommen in der diplomatischen Depeschenkammer von European Dominion! Angemeldete Herrscher können hier Botschaften austauschen.',
    timestamp: '16:18',
    time: Date.now()
  }
];

let chatHistory = [];
let flushTimer = null;
const lastMessageTime = new Map();

function loadHistory() {
  try {
    if (fs.existsSync(chatFilePath)) {
      const data = JSON.parse(fs.readFileSync(chatFilePath, 'utf8'));
      if (Array.isArray(data) && data.length > 0) {
        chatHistory = data.slice(-MAX_MESSAGES);
        return;
      }
    }
  } catch (err) {
    console.error('[CHAT] Error loading chat history:', err.message);
  }
  chatHistory = [...defaultHistory];
  flushHistory();
}

function flushHistory() {
  try {
    const dir = path.dirname(chatFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${chatFilePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(chatHistory.slice(-MAX_MESSAGES), null, 2), 'utf8');
    fs.renameSync(tmpPath, chatFilePath);
  } catch (err) {
    console.error('[CHAT] Error saving chat history:', err.message);
  }
}

function scheduleSave() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushHistory();
  }, FLUSH_DEBOUNCE_MS);
  if (flushTimer.unref) {
    flushTimer.unref();
  }
}

// Initialize on module load
loadHistory();

function getHistory() {
  return chatHistory.slice(-MAX_MESSAGES);
}

function addMessage({ user, text, simulation }) {
  if (!user) {
    return { success: false, error: 'Nicht angemeldet.' };
  }

  const userKey = user.id || user.username;
  const nowMs = Date.now();
  const lastTime = lastMessageTime.get(userKey) || 0;
  if (nowMs - lastTime < MESSAGE_COOLDOWN_MS) {
    return { success: false, error: 'Bitte warte kurz zwischen Depeschen.' };
  }

  const cleanText = (text || '').trim();
  if (!cleanText) {
    return { success: false, error: 'Nachricht darf nicht leer sein.' };
  }
  if (cleanText.length > 500) {
    return { success: false, error: 'Nachricht darf maximal 500 Zeichen lang sein.' };
  }

  lastMessageTime.set(userKey, nowMs);

  let nationName = 'Reichsunmittelbar';
  let nationColor = 'rgb(148, 163, 184)';
  const nationTag = user.nationTag || (user.role === 'admin' ? simulation?.playerNation : null);

  if (nationTag && simulation?.nations && simulation.nations[nationTag]) {
    const nat = simulation.nations[nationTag];
    nationName = nat.name || nationTag;
    nationColor = nat.color || nationColor;
  } else if (user.role === 'admin') {
    nationName = 'Spielleitung (Admin)';
    nationColor = 'rgb(245, 158, 11)';
  }

  const now = new Date();
  const timeString = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

  const message = {
    id: `msg_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    userId: userKey,
    username: user.username,
    role: user.role || 'player',
    nationTag: nationTag,
    nationName: nationName,
    nationColor: nationColor,
    text: cleanText,
    timestamp: timeString,
    time: nowMs
  };

  chatHistory.push(message);
  if (chatHistory.length > MAX_MESSAGES) {
    chatHistory = chatHistory.slice(-MAX_MESSAGES);
  }
  scheduleSave();

  return { success: true, message };
}

module.exports = {
  getHistory,
  addMessage
};
