const fs = require('fs');
const path = require('path');

const savesDir = path.resolve(__dirname, '../saves');
if (!fs.existsSync(savesDir)) {
  fs.mkdirSync(savesDir, { recursive: true });
}

const VALID_SAVE_NAME = /^[a-zA-Z0-9_-]{1,64}$/;

function sanitizeSaveName(rawName) {
  if (typeof rawName !== 'string') {
    return { valid: false, error: 'Save name must be a string' };
  }
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) {
    return { valid: false, error: 'Invalid save name' };
  }
  const cleaned = trimmed.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!VALID_SAVE_NAME.test(cleaned)) {
    return { valid: false, error: 'Save name must be 1-64 characters (letters, numbers, _, -)' };
  }
  return { valid: true, name: cleaned };
}

function resolveSavePath(name) {
  const resolvedDir = path.resolve(savesDir);
  const filepath = path.resolve(resolvedDir, `${name}.json`);
  if (!filepath.startsWith(resolvedDir + path.sep)) {
    return null;
  }
  return filepath;
}

function saveGameState(simulationState, saveName = null) {
  try {
    if (!simulationState || typeof simulationState !== 'object') {
      return { success: false, error: 'Invalid simulation state' };
    }

    let name;
    if (saveName !== null && saveName !== undefined && String(saveName).trim() !== '') {
      const check = sanitizeSaveName(saveName);
      if (!check.valid) {
        return { success: false, error: check.error };
      }
      name = check.name;
    } else {
      const d = simulationState.date || { year: 0, month: 0, day: 0 };
      const timestamp = new Date().toISOString().replace(/[^a-zA-Z0-9]/g, '-');
      const generated = `save_${d.year}_${d.month}_${d.day}_${timestamp}`.slice(0, 64);
      const check = sanitizeSaveName(generated);
      if (!check.valid) {
        return { success: false, error: check.error };
      }
      name = check.name;
    }

    const filepath = resolveSavePath(name);
    if (!filepath) {
      return { success: false, error: 'Invalid save path' };
    }

    if (!fs.existsSync(savesDir)) {
      fs.mkdirSync(savesDir, { recursive: true });
    }

    const saveData = {
      saveName: name,
      savedAt: new Date().toISOString(),
      state: simulationState
    };

    const tmpPath = `${filepath}.tmp`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(saveData), 'utf8');
      fs.renameSync(tmpPath, filepath);
    } catch (writeErr) {
      if (fs.existsSync(tmpPath)) {
        try { fs.unlinkSync(tmpPath); } catch (_) { /* ignore cleanup error */ }
      }
      throw writeErr;
    }

    console.log(`[SAVE] Game state saved successfully to ${name}.json`);
    return { success: true, saveName: name };
  } catch (err) {
    console.error('[SAVE] Failed to save game state:', err.message);
    return { success: false, error: 'Failed to save game state' };
  }
}

function loadGameState(saveName) {
  try {
    const check = sanitizeSaveName(saveName);
    if (!check.valid) {
      return { success: false, error: check.error };
    }

    const filepath = resolveSavePath(check.name);
    if (!filepath) {
      return { success: false, error: 'Invalid save path' };
    }

    if (!fs.existsSync(filepath)) {
      return { success: false, error: 'Save file not found' };
    }

    const raw = fs.readFileSync(filepath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.state) {
      return { success: false, error: 'Corrupted save file' };
    }

    console.log(`[LOAD] Game state loaded from ${check.name}.json`);
    return { success: true, data: parsed.state };
  } catch (err) {
    console.error('[LOAD] Failed to load game state:', err.message);
    return { success: false, error: 'Failed to load game state' };
  }
}

function listSaves() {
  try {
    if (!fs.existsSync(savesDir)) return [];
    const files = fs.readdirSync(savesDir).filter(f => f.endsWith('.json'));
    const results = [];
    for (const f of files) {
      const namePart = f.slice(0, -5);
      if (!VALID_SAVE_NAME.test(namePart)) continue;
      const fullPath = resolveSavePath(namePart);
      if (!fullPath) continue;
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        results.push({
          name: namePart,
          size: stat.size,
          modified: stat.mtime
        });
      } catch (_) {
        // Skip unreadable entry
      }
    }
    return results.sort((a, b) => b.modified - a.modified);
  } catch (err) {
    console.error('[SAVE] Failed to list saves:', err.message);
    return [];
  }
}

module.exports = {
  saveGameState,
  loadGameState,
  listSaves
};
