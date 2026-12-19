const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { simulation, BUILDING_TYPES } = require('./simulation');
const { saveGameState, loadGameState, listSaves } = require('./saveManager');
const {
  readUsers,
  loginUser,
  registerUser,
  getClaimedNations,
  getUserFromToken,
  logoutUser,
  adminSetUserNation
} = require('./auth');
const chat = require('./chat');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/ws', maxPayload: 64 * 1024 });

const WS_MAX_BUFFERED_BYTES = 2 * 1024 * 1024; // 2 MB backpressure limit
const WS_HEARTBEAT_INTERVAL_MS = 30 * 1000;

app.use(cors());
app.use(express.json());

// Serve static assets from client/public/assets and client/dist
app.use('/assets', express.static(path.join(__dirname, '../client/public/assets')));
app.use('/data', express.static(path.join(__dirname, '../client/public/data')));
app.use(express.static(path.join(__dirname, '../client/dist')));

// Initialize simulation
simulation.init();

// In-memory pre-serialized & pre-gzipped cache for /api/provinces
let provinceCache = null; // { raw: Buffer, gzip: Buffer, etag: string }

function getProvinceCache() {
  if (provinceCache) return provinceCache;
  const json = JSON.stringify(simulation.getProvincesData());
  const raw = Buffer.from(json, 'utf8');
  const gzip = zlib.gzipSync(raw, { level: zlib.constants.Z_BEST_SPEED });
  const etag = `"${crypto.createHash('sha1').update(raw).digest('hex')}"`;
  provinceCache = { raw, gzip, etag };
  return provinceCache;
}

function invalidateProvinceCache() {
  provinceCache = null;
}

// Pre-warm province cache on startup so first client gets instant response
try {
  getProvinceCache();
} catch (err) {
  console.error('[CACHE] Failed to pre-warm province cache:', err.message);
}

// Compact single-nation payload helper
function buildCompactNationPayload(tag) {
  if (typeof simulation.getCompactNationsUpdate === 'function') {
    const compactAll = simulation.getCompactNationsUpdate();
    if (compactAll && compactAll[tag]) return compactAll[tag];
  }
  const n = simulation.nations.get(tag);
  if (!n) return null;
  return {
    tag: n.tag,
    name: n.name,
    treasury: n.treasury,
    income: n.income,
    expenses: n.expenses,
    manpower: n.manpower,
    stability: n.stability,
    prestige: n.prestige,
    researchPoints: n.researchPoints,
    warExhaustion: n.warExhaustion
  };
}

// Broadcast helper for WebSockets with zero-client skip and backpressure guard
function broadcast(data) {
  if (wss.clients.size === 0) return;
  const payload = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    if (client.bufferedAmount > WS_MAX_BUFFERED_BYTES) continue;
    client.send(payload);
  }
}

// Attach broadcast to simulation ticks
const originalProcessTick = simulation.processTick.bind(simulation);
simulation.processTick = function () {
  originalProcessTick();
  if (wss.clients.size === 0) return;

  const nationsDelta = typeof simulation.getCompactNationsUpdate === 'function'
    ? simulation.getCompactNationsUpdate()
    : Object.fromEntries(simulation.nations);

  broadcast({
    type: 'TICK_UPDATE',
    date: simulation.date,
    tickCount: simulation.tickCount,
    nationsDelta,
    eventsNew: Array.isArray(simulation.newEventsThisTick) ? simulation.newEventsThisTick : [],
    constructionQueue: simulation.constructionQueue,
    armies: simulation.armies
  });
};

// Unit type mapping for 1618 recruitment
const UNIT_TYPE_MAP = {
  pike_and_shot: { field: 'line_infantry', cost: 120, count: 1000 },
  infantry: { field: 'line_infantry', cost: 120, count: 1000 },
  line_infantry: { field: 'line_infantry', cost: 120, count: 1000 },
  cuirassier: { field: 'cavalry', cost: 220, count: 500 },
  harquebusier: { field: 'cavalry', cost: 220, count: 500 },
  cavalry: { field: 'cavalry', cost: 220, count: 500 },
  field_artillery: { field: 'artillery', cost: 350, count: 200 },
  artillery: { field: 'artillery', cost: 350, count: 200 }
};

// REST API Endpoints
// Auth Endpoints
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const result = loginUser(username, password);
  res.json(result);
});

app.post('/api/auth/register', (req, res) => {
  const { username, password, nationTag } = req.body || {};
  const nationsList = Array.from(simulation.nations.values());
  const result = registerUser(username, password, nationTag, nationsList);
  res.json(result);
});

app.get('/api/auth/me', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '') || req.query.token;
  const user = getUserFromToken(token);
  res.json({ user });
});

app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '') || req.body?.token;
  logoutUser(token);
  res.json({ success: true });
});

app.get('/api/auth/claimed-nations', (req, res) => {
  res.json(getClaimedNations());
});

app.post('/api/auth/admin/set-nation', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '') || req.body?.token;
  const caller = getUserFromToken(token);
  if (!caller || caller.role !== 'admin') {
    return res.status(403).json({ success: false, error: 'Nur Administratoren haben hierfür die Berechtigung.' });
  }

  const { targetUsername, nationTag } = req.body || {};
  const nationsList = Array.from(simulation.nations.values());
  const result = adminSetUserNation(targetUsername, nationTag, nationsList);
  res.json(result);
});

// Chat Endpoints
app.get('/api/chat/messages', (req, res) => {
  res.json({ success: true, messages: chat.getHistory() });
});

app.post('/api/chat/send', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '') || req.body?.token;
  const user = getUserFromToken(token);
  if (!user) {
    return res.status(401).json({ success: false, error: 'Nur angemeldete Herrscher können im Diplomatenchat schreiben. Bitte melde dich an!' });
  }
  const result = chat.addMessage({ user, text: req.body?.text, simulation });
  if (!result.success) {
    return res.status(400).json(result);
  }
  broadcast({ type: 'CHAT_MESSAGE', message: result.message });
  res.json(result);
});

app.get('/api/state', (req, res) => {
  res.json(simulation.getStateSnapshot());
});

app.get('/api/provinces', (req, res) => {
  const cache = getProvinceCache();
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.set('ETag', cache.etag);
  res.set('Cache-Control', 'public, max-age=3600');
  res.set('Vary', 'Accept-Encoding');

  if (req.headers['if-none-match'] === cache.etag) {
    return res.status(304).end();
  }

  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (/\bgzip\b/i.test(acceptEncoding)) {
    res.set('Content-Encoding', 'gzip');
    return res.send(cache.gzip);
  }

  return res.send(cache.raw);
});

app.get('/api/building-types', (req, res) => {
  res.json(BUILDING_TYPES);
});

app.get('/api/saves', (req, res) => {
  res.json(listSaves());
});

app.post('/api/save', (req, res) => {
  const { name } = req.body || {};
  const result = saveGameState(simulation.getStateSnapshot(), name);
  if (!result.success) {
    return res.status(400).json(result);
  }
  return res.json(result);
});

app.post('/api/load', (req, res) => {
  const { name } = req.body || {};
  const result = loadGameState(name);
  if (!result.success) {
    return res.status(400).json(result);
  }

  try {
    const s = result.data;
    if (typeof simulation.restoreSnapshot === 'function') {
      simulation.restoreSnapshot(s);
    } else {
      if (s.date) simulation.date = s.date;
      if (typeof s.tickCount === 'number') simulation.tickCount = s.tickCount;
      if (s.playerNation && simulation.nations.has(s.playerNation)) {
        simulation.playerNation = s.playerNation;
      }
      simulation.constructionQueue = Array.isArray(s.constructionQueue) ? s.constructionQueue : [];
      simulation.armies = Array.isArray(s.armies) ? s.armies : [];
      simulation.events = Array.isArray(s.events) ? s.events : [];

      if (s.nations && typeof s.nations === 'object') {
        for (const [tag, nData] of Object.entries(s.nations)) {
          if (simulation.nations.has(tag) && nData && typeof nData === 'object') {
            Object.assign(simulation.nations.get(tag), nData);
          }
        }
      }
    }

    invalidateProvinceCache();
    broadcast({ type: 'STATE_RESET', state: simulation.getStateSnapshot() });
    return res.json({ success: true });
  } catch (err) {
    console.error('[LOAD] Failed to restore snapshot:', err.message);
    return res.status(500).json({ success: false, error: 'Fehler beim Wiederherstellen des Spielstands' });
  }
});

app.post('/api/action', (req, res) => {
  const { action, payload } = req.body || {};
  if (typeof action !== 'string' || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return res.status(400).json({ success: false, error: 'Ungültige Anfrage' });
  }

  console.log(`[ACTION] Received ${action}:`, payload);

  switch (action) {
    case 'SET_PAUSE': {
      if (typeof payload.isPaused !== 'boolean') {
        return res.status(400).json({ success: false, error: 'isPaused muss ein Boolean sein' });
      }
      if (payload.isPaused) simulation.pause();
      else simulation.start();
      broadcast({ type: 'PAUSE_UPDATE', isPaused: simulation.isPaused });
      return res.json({ success: true, isPaused: simulation.isPaused });
    }
    case 'SET_SPEED': {
      const speed = Number(payload.speed);
      if (!Number.isFinite(speed) || speed <= 0) {
        return res.status(400).json({ success: false, error: 'Ungültige Geschwindigkeit' });
      }
      simulation.setSpeed(speed);
      broadcast({ type: 'SPEED_UPDATE', speed: simulation.speed });
      return res.json({ success: true, speed: simulation.speed });
    }
    case 'SELECT_NATION': {
      if (typeof payload.tag !== 'string' || !simulation.nations.has(payload.tag)) {
        return res.status(400).json({ success: false, error: 'Unbekannte Nation' });
      }
      simulation.playerNation = payload.tag;
      broadcast({ type: 'PLAYER_NATION_UPDATE', playerNation: simulation.playerNation });
      return res.json({ success: true, playerNation: simulation.playerNation });
    }
    case 'BUILD': {
      const result = simulation.startConstruction(payload.pid, payload.buildingType, simulation.playerNation);
      if (result.success) {
        broadcast({
          type: 'CONSTRUCTION_UPDATE',
          queue: simulation.constructionQueue
        });
        const compactNation = buildCompactNationPayload(simulation.playerNation);
        if (compactNation) {
          broadcast({
            type: 'NATION_UPDATE',
            tag: simulation.playerNation,
            nation: compactNation
          });
        }
      }
      return res.json(result);
    }
    case 'TOGGLE_SUBSIDY': {
      const result = simulation.toggleSubsidy(payload.pid, payload.subsidyType, simulation.playerNation);
      if (result.success) {
        const prov = simulation.provinces.get(payload.pid);
        if (prov) {
          broadcast({
            type: 'PROVINCE_UPDATE',
            province: { id: prov.id, subsidies: prov.subsidies }
          });
        }
      }
      return res.json(result);
    }
    case 'SET_STRAIT_TOLL': {
      const result = simulation.setStraitToll(payload.straitId, payload.tollRate, payload.isBlockaded, simulation.playerNation);
      if (result.success) {
        broadcast({
          type: 'STRAITS_UPDATE',
          straits: Object.fromEntries(simulation.straits),
          events: simulation.events
        });
      }
      return res.json(result);
    }
    case 'RECRUIT_UNIT': {
      const prov = simulation.provinces.get(payload.pid);
      const nation = simulation.nations.get(simulation.playerNation);
      if (!nation) {
        return res.status(400).json({ success: false, error: 'Nation ungültig' });
      }
      if (!prov || prov.owner !== simulation.playerNation) {
        return res.status(400).json({ success: false, error: 'Nicht eure Provinz' });
      }

      const unitSpec = UNIT_TYPE_MAP[payload.unitType];
      if (!unitSpec) {
        return res.status(400).json({ success: false, error: 'Ungültiger Einheitentyp' });
      }

      if (nation.treasury < unitSpec.cost) {
        return res.status(400).json({ success: false, error: 'Zu wenig Gold' });
      }

      nation.treasury -= unitSpec.cost;

      // Find or create army at province
      let army = simulation.armies.find(a => a.pid === payload.pid && a.nation === simulation.playerNation);
      if (!army) {
        if (typeof simulation.nextArmyId !== 'number') {
          simulation.nextArmyId = simulation.armies.length + 1;
        }
        army = {
          id: `army_${simulation.nextArmyId++}`,
          name: `Garnison von ${prov.name}`,
          nation: simulation.playerNation,
          pid: payload.pid,
          units: { line_infantry: 0, cavalry: 0, artillery: 0 },
          morale: 90,
          organization: 80,
          general: 'Regimentskommandeur',
          isMoving: false,
          path: [],
          targetPid: null,
          movementProgress: 0
        };
        simulation.armies.push(army);
      }

      army.units[unitSpec.field] = (army.units[unitSpec.field] || 0) + unitSpec.count;

      broadcast({
        type: 'ARMIES_UPDATE',
        armies: simulation.armies
      });
      const compactNation = buildCompactNationPayload(simulation.playerNation);
      if (compactNation) {
        broadcast({
          type: 'NATION_UPDATE',
          tag: simulation.playerNation,
          nation: compactNation
        });
      }
      return res.json({ success: true, army });
    }
    case 'MOVE_ARMY': {
      const army = simulation.armies.find(a => a.id === payload.armyId);
      if (!army || army.nation !== simulation.playerNation) {
        return res.status(400).json({ success: false, error: 'Armee ungültig' });
      }
      if (!simulation.provinces.has(payload.targetPid)) {
        return res.status(400).json({ success: false, error: 'Zielprovinz ungültig' });
      }
      army.path = [];
      army.isMoving = true;
      army.targetPid = payload.targetPid;
      army.movementProgress = 0;
      broadcast({ type: 'ARMIES_UPDATE', armies: simulation.armies });
      return res.json({ success: true, army });
    }
    default:
      return res.status(400).json({ success: false, error: `Unbekannte Aktion: ${action}` });
  }
});

// WebSocket server error handling & heartbeat
wss.on('error', (err) => {
  console.error('[WS Server] Error:', err);
});

const heartbeatInterval = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, WS_HEARTBEAT_INTERVAL_MS);

wss.on('close', () => {
  clearInterval(heartbeatInterval);
});

// WebSocket Connection handling
wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('error', (err) => {
    console.error('[WS Client] Error:', err.message);
  });

  console.log('[WS] Client connected.');
  // Send initial full snapshot
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'INIT_STATE',
      state: simulation.getStateSnapshot()
    }));

    // Send initial chat history
    ws.send(JSON.stringify({
      type: 'CHAT_HISTORY',
      messages: chat.getHistory()
    }));
  }

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      if (data && data.type === 'SEND_CHAT') {
        const user = getUserFromToken(data.token);
        if (user) {
          const result = chat.addMessage({ user, text: data.text, simulation });
          if (result.success) {
            broadcast({ type: 'CHAT_MESSAGE', message: result.message });
          }
        }
      }
    } catch (err) {
      console.error('[WS] Message parse error:', err.message);
    }
  });

  ws.on('close', () => {
    console.log('[WS] Client disconnected.');
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/dist/index.html'));
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`=== [EUROPEAN DOMINION SERVER] RUNNING ON HTTP & WS PORT ${PORT} ===`);
});

// Graceful shutdown
let isShuttingDown = false;
function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[SERVER] Received ${signal}, shutting down gracefully...`);

  clearInterval(heartbeatInterval);
  try {
    simulation.pause();
  } catch (err) {
    console.error('[SERVER] Error pausing simulation:', err.message);
  }

  wss.close(() => {
    console.log('[WS] Server closed.');
  });

  server.close(() => {
    console.log('[HTTP] Server closed.');
    process.exit(0);
  });

  setTimeout(() => {
    console.warn('[SERVER] Forced shutdown after timeout.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
