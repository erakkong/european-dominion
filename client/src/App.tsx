import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Province,
  Nation,
  Region,
  Strait,
  ConstructionItem,
  Army,
  GameEvent,
  DateState,
  MapMode,
  User,
  ChatMessage,
} from './types';
import { audioEngine, AudioState, TRACKS } from './audio/AudioEngine';
import { TopBar } from './components/TopBar';
import { MapCanvas } from './components/MapCanvas';
import { ProvinceDrawer } from './components/ProvinceDrawer';
import { LeftPanel } from './components/LeftPanel';
import { RightPanel } from './components/RightPanel';
import { StraitModal } from './components/StraitModal';
import { NationSelectModal } from './components/NationSelectModal';
import { SaveLoadModal } from './components/SaveLoadModal';
import { BottomTicker } from './components/BottomTicker';
import { AuthModal } from './components/AuthModal';
import { ChatWidget } from './components/ChatWidget';
import { AudioControlPopover } from './components/AudioControlPopover';
import { ToastContainer, ToastMessage } from './components/ToastContainer';

const MAX_EVENTS = 50;
const TOAST_DURATION_MS = 4000;
const WS_MAX_BACKOFF_MS = 15000;

function mergeUniqueEvents(existing: GameEvent[], incoming: GameEvent[]): GameEvent[] {
  if (incoming.length === 0) return existing;
  const seen = new Set<string>();
  const merged: GameEvent[] = [];
  for (const ev of [...incoming, ...existing]) {
    if (!ev || seen.has(ev.id)) continue;
    seen.add(ev.id);
    merged.push(ev);
    if (merged.length >= MAX_EVENTS) break;
  }
  return merged;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export default function App() {
  // Game State
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [nations, setNations] = useState<Record<string, Nation>>({});
  const [regions, setRegions] = useState<Record<string, Region>>({});
  const [straits, setStraits] = useState<Record<string, Strait>>({});
  const [armies, setArmies] = useState<Army[]>([]);
  const [constructionQueue, setConstructionQueue] = useState<ConstructionItem[]>([]);
  const [events, setEvents] = useState<GameEvent[]>([]);

  // Simulation controls
  const [date, setDate] = useState<DateState>({ year: 1618, month: 5, day: 23 });
  const [isPaused, setIsPaused] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1);
  const [playerNationTag, setPlayerNationTag] = useState<string>('swe2_m');

  // UI state
  const [mapMode, setMapMode] = useState<MapMode>('political');
  const [selectedProvinceId, setSelectedProvinceId] = useState<number | null>(null);
  const [selectedStraitId, setSelectedStraitId] = useState<string | null>(null);
  const [isLeftPanelOpen, setIsLeftPanelOpen] = useState<boolean>(false);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState<boolean>(false);
  const [isNationSelectOpen, setIsNationSelectOpen] = useState<boolean>(false);
  const [isSaveLoadOpen, setIsSaveLoadOpen] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const toastSeqRef = useRef<number>(0);

  // Audio state
  const [audioState, setAudioState] = useState<AudioState>(() => audioEngine.getState());

  // Refs for latest values inside WebSocket & keyboard listeners
  const wsRef = useRef<WebSocket | null>(null);
  const isChatOpenRef = useRef<boolean>(isChatOpen);
  const currentUserRef = useRef<User | null>(currentUser);
  const isPausedRef = useRef<boolean>(isPaused);
  const hadConnectedRef = useRef<boolean>(false);
  const connectionLostNotifiedRef = useRef<boolean>(false);
  const modalStateRef = useRef({
    isAuthModalOpen,
    isSaveLoadOpen,
    isNationSelectOpen,
    selectedStraitId,
    isChatOpen,
    selectedProvinceId,
    isRightPanelOpen,
    isLeftPanelOpen,
  });

  useEffect(() => {
    isChatOpenRef.current = isChatOpen;
  }, [isChatOpen]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    modalStateRef.current = {
      isAuthModalOpen,
      isSaveLoadOpen,
      isNationSelectOpen,
      selectedStraitId,
      isChatOpen,
      selectedProvinceId,
      isRightPanelOpen,
      isLeftPanelOpen,
    };
  }, [
    isAuthModalOpen,
    isSaveLoadOpen,
    isNationSelectOpen,
    selectedStraitId,
    isChatOpen,
    selectedProvinceId,
    isRightPanelOpen,
    isLeftPanelOpen,
  ]);

  // Derived selections (never stale across delta updates)
  const selectedProvince = useMemo(() => {
    if (selectedProvinceId === null) return null;
    return provinces.find((p) => p.id === selectedProvinceId) ?? null;
  }, [provinces, selectedProvinceId]);

  const selectedStrait = useMemo(() => {
    if (selectedStraitId === null) return null;
    return straits[selectedStraitId] ?? null;
  }, [straits, selectedStraitId]);

  const currentPlayerNation = useMemo(
    () => nations[playerNationTag] ?? null,
    [nations, playerNationTag]
  );

  // Toast helpers
  const dismissToast = useCallback((id: string) => {
    const timerId = toastTimersRef.current.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (type: ToastMessage['type'], title: string, message?: string) => {
      toastSeqRef.current += 1;
      const id = `toast-${Date.now()}-${toastSeqRef.current}`;
      setToasts((prev) => [...prev.slice(-4), { id, type, title, message }]);
      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, TOAST_DURATION_MS);
      toastTimersRef.current.set(id, timerId);
    },
    []
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  // Subscribe to AudioEngine
  useEffect(() => {
    return audioEngine.subscribe(setAudioState);
  }, []);

  // Apply full server state helper
  const applyFullState = useCallback((state: any) => {
    if (!state) return;
    if (state.date) setDate(state.date);
    if (typeof state.isPaused === 'boolean') setIsPaused(state.isPaused);
    if (typeof state.speed === 'number') setSpeed(state.speed);
    if (state.playerNation) setPlayerNationTag(state.playerNation);
    if (state.nations) setNations(state.nations);
    if (state.regions) setRegions(state.regions);
    if (state.straits) setStraits(state.straits);
    setConstructionQueue(state.constructionQueue || []);
    setArmies(state.armies || []);
    setEvents(state.events || []);
  }, []);

  // Dispatch Action Helper
  const sendAction = useCallback(
    async (action: string, payload: any) => {
      try {
        const res = await fetch('/api/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, payload }),
        });
        if (!res.ok) {
          audioEngine.playSfx('error');
          addToast('error', 'Aktion fehlgeschlagen', `Server antwortete mit HTTP ${res.status}.`);
          return { success: false, error: `HTTP ${res.status}` };
        }
        const data = await res.json();
        if (data && data.success === false && data.error) {
          audioEngine.playSfx('error');
          addToast('error', 'Aktion abgelehnt', String(data.error));
        }
        return data;
      } catch (err) {
        console.error('[ACTION] Error:', err);
        audioEngine.playSfx('error');
        addToast('error', 'Verbindungsfehler', 'Aktion konnte nicht gesendet werden.');
        return { success: false, error: err };
      }
    },
    [addToast]
  );

  // Initial Data Fetch & Auth Restore (with AbortController)
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadInitialData() {
      try {
        setIsLoading(true);
        console.log('[APP] Fetching initial game datasets...');
        const [provRes, stateRes] = await Promise.all([
          fetch('/api/provinces', { signal: controller.signal }),
          fetch('/api/state', { signal: controller.signal }),
        ]);

        if (!provRes.ok) {
          throw new Error(`Provinzen konnten nicht geladen werden (HTTP ${provRes.status})`);
        }
        if (!stateRes.ok) {
          throw new Error(`Spielzustand konnte nicht geladen werden (HTTP ${stateRes.status})`);
        }

        const [provData, stateData] = await Promise.all([provRes.json(), stateRes.json()]);
        if (cancelled) return;

        setProvinces(provData || []);
        if (stateData) {
          applyFullState(stateData);
          if (!stateData.playerNation) {
            setPlayerNationTag('swe2_m');
          }
        }

        // Restore auth session from localStorage
        const savedToken = localStorage.getItem('pax_token');
        if (savedToken) {
          try {
            const meRes = await fetch('/api/auth/me', {
              headers: { Authorization: `Bearer ${savedToken}` },
              signal: controller.signal,
            });
            if (meRes.ok) {
              const meData = await meRes.json();
              if (!cancelled) {
                if (meData.user) {
                  setCurrentUser(meData.user);
                  if (meData.user.nationTag) {
                    setPlayerNationTag(meData.user.nationTag);
                  }
                } else {
                  localStorage.removeItem('pax_token');
                  localStorage.removeItem('pax_user');
                }
              }
            } else if (meRes.status === 401 || meRes.status === 403) {
              localStorage.removeItem('pax_token');
              localStorage.removeItem('pax_user');
            }
          } catch (err: any) {
            if (err?.name !== 'AbortError') {
              // Silently ignore network error on session check
            }
          }
        }

        // Fetch recent diplomatic chat messages
        try {
          const chatRes = await fetch('/api/chat/messages', { signal: controller.signal });
          if (chatRes.ok) {
            const chatData = await chatRes.json();
            if (!cancelled && chatData?.messages) {
              setChatMessages(chatData.messages);
            }
          }
        } catch (err: any) {
          if (err?.name !== 'AbortError') {
            // Silently ignore chat loading error
          }
        }
      } catch (err: any) {
        if (err?.name === 'AbortError' || cancelled) return;
        console.error('[APP] Data loading error:', err);
        audioEngine.playSfx('error');
        addToast(
          'error',
          'Ladefehler',
          err?.message || 'Spieldaten konnten nicht vom Server geladen werden.'
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadInitialData();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [applyFullState, addToast]);

  // WebSocket Setup with Exponential Backoff Auto-Reconnect (deps: [] semantics)
  useEffect(() => {
    let disposed = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    const handleNewEventsSfx = (newEvents: GameEvent[]) => {
      let playedWar = false;
      let playedNotice = false;
      for (const ev of newEvents) {
        if (!ev) continue;
        if (ev.type === 'war' && !playedWar) {
          audioEngine.playSfx('cannon');
          audioEngine.setMood('war');
          playedWar = true;
        } else if ((ev.type === 'diplomatic' || ev.type === 'historic') && !playedNotice) {
          audioEngine.playSfx('notification');
          playedNotice = true;
        }
        if (playedWar && playedNotice) break;
      }
    };

    const connect = () => {
      if (disposed) return;

      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) {
          socket.close();
          return;
        }
        console.log('[WS] Connected to European Dominion server.');
        attempt = 0;
        if (hadConnectedRef.current && connectionLostNotifiedRef.current) {
          addToast('success', 'Verbindung wiederhergestellt', 'Echtzeit-Synchronisation aktiv.');
        }
        hadConnectedRef.current = true;
        connectionLostNotifiedRef.current = false;
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          switch (msg.type) {
            case 'INIT_STATE':
              applyFullState(msg.state);
              break;
            case 'TICK_UPDATE':
              if (msg.date) setDate(msg.date);
              if (msg.nationsDelta && typeof msg.nationsDelta === 'object') {
                setNations((prev) => ({ ...prev, ...msg.nationsDelta }));
              } else if (msg.nations) {
                setNations(msg.nations);
              }
              if (msg.regions) setRegions(msg.regions);
              if (msg.constructionQueue !== undefined) {
                setConstructionQueue(msg.constructionQueue || []);
              }
              if (msg.armies !== undefined) {
                setArmies(msg.armies || []);
              }
              if (Array.isArray(msg.eventsNew) && msg.eventsNew.length > 0) {
                setEvents((prev) => mergeUniqueEvents(prev, msg.eventsNew));
                handleNewEventsSfx(msg.eventsNew);
              } else if (msg.events) {
                setEvents(msg.events);
              }
              break;
            case 'NATION_UPDATE':
              if (msg.nationTag && msg.nation) {
                setNations((prev) => ({ ...prev, [msg.nationTag]: msg.nation }));
              } else if (msg.nations) {
                setNations(msg.nations);
              }
              break;
            case 'PAUSE_UPDATE':
              setIsPaused(msg.isPaused);
              audioEngine.playSfx(msg.isPaused ? 'pause' : 'tickSpeed');
              break;
            case 'SPEED_UPDATE':
              setSpeed(msg.speed);
              audioEngine.playSfx('tickSpeed');
              break;
            case 'PLAYER_NATION_UPDATE':
              setPlayerNationTag(msg.playerNation);
              audioEngine.playSfx('fanfare');
              break;
            case 'CONSTRUCTION_UPDATE':
              if (msg.queue !== undefined) setConstructionQueue(msg.queue);
              if (msg.nationsDelta && typeof msg.nationsDelta === 'object') {
                setNations((prev) => ({ ...prev, ...msg.nationsDelta }));
              } else if (msg.nations) {
                setNations(msg.nations);
              }
              audioEngine.playSfx('build', 0.45);
              break;
            case 'STRAITS_UPDATE':
              if (msg.straits) setStraits(msg.straits);
              if (Array.isArray(msg.eventsNew) && msg.eventsNew.length > 0) {
                setEvents((prev) => mergeUniqueEvents(prev, msg.eventsNew));
              } else if (msg.events) {
                setEvents(msg.events);
              }
              audioEngine.playSfx('straitToll');
              break;
            case 'ARMIES_UPDATE':
              if (msg.armies !== undefined) setArmies(msg.armies);
              if (msg.nationsDelta && typeof msg.nationsDelta === 'object') {
                setNations((prev) => ({ ...prev, ...msg.nationsDelta }));
              } else if (msg.nations) {
                setNations(msg.nations);
              }
              break;
            case 'PROVINCE_UPDATE':
              if (msg.province && msg.province.id !== undefined) {
                setProvinces((prev) =>
                  prev.map((p) => (p.id === msg.province.id ? { ...p, ...msg.province } : p))
                );
              }
              break;
            case 'STATE_RESET':
              applyFullState(msg.state);
              break;
            case 'CHAT_HISTORY':
              if (msg.messages) {
                setChatMessages(msg.messages);
              }
              break;
            case 'CHAT_MESSAGE':
              if (msg.message) {
                setChatMessages((prev) => {
                  if (prev.some((m) => m.id === msg.message.id)) return prev;
                  return [...prev.slice(-99), msg.message];
                });
                const isOwnMessage =
                  currentUserRef.current !== null &&
                  msg.message.userId === currentUserRef.current.id;
                if (!isChatOpenRef.current) {
                  setUnreadChatCount((c) => c + 1);
                }
                if (!isChatOpenRef.current || !isOwnMessage) {
                  audioEngine.playSfx('chat');
                }
              }
              break;
            default:
              break;
          }
        } catch (e) {
          console.error('[WS] Parse error:', e);
        }
      };

      socket.onerror = (err) => {
        console.error('[WS] Socket error:', err);
      };

      socket.onclose = () => {
        if (wsRef.current === socket) {
          wsRef.current = null;
        }
        if (disposed) return;

        console.log('[WS] Disconnected. Scheduling reconnect...');
        if (!connectionLostNotifiedRef.current) {
          connectionLostNotifiedRef.current = true;
          addToast(
            'warning',
            'Verbindung unterbrochen',
            'Versuche automatisch, erneut zu verbinden...'
          );
        }

        const baseDelay = Math.min(WS_MAX_BACKOFF_MS, 1000 * 2 ** attempt);
        const jitter = Math.random() * 500;
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, baseDelay + jitter);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [applyFullState, addToast]);

  // Actions (memoized with useCallback)
  const handleLoginSuccess = useCallback(
    (user: User, _token: string) => {
      setCurrentUser(user);
      if (user.nationTag) {
        setPlayerNationTag(user.nationTag);
        sendAction('SELECT_NATION', { tag: user.nationTag });
      }
    },
    [sendAction]
  );

  const handleLogout = useCallback(() => {
    const token = localStorage.getItem('pax_token');
    fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    }).catch(() => {});
    localStorage.removeItem('pax_token');
    localStorage.removeItem('pax_user');
    setCurrentUser(null);
  }, []);

  const handleTogglePause = useCallback(() => {
    sendAction('SET_PAUSE', { isPaused: !isPausedRef.current });
  }, [sendAction]);

  const handleSetSpeed = useCallback(
    (s: number) => {
      sendAction('SET_SPEED', { speed: s });
    },
    [sendAction]
  );

  const handleSelectNation = useCallback(
    (tag: string) => {
      sendAction('SELECT_NATION', { tag });
    },
    [sendAction]
  );

  const handleStartBuild = useCallback(
    (pid: number, buildingType: string) => {
      audioEngine.playSfx('build');
      sendAction('BUILD', { pid, buildingType });
    },
    [sendAction]
  );

  const handleToggleSubsidy = useCallback(
    (pid: number, subsidyType: string) => {
      audioEngine.playSfx('coin');
      sendAction('TOGGLE_SUBSIDY', { pid, subsidyType });
    },
    [sendAction]
  );

  const handleRecruitUnit = useCallback(
    (pid: number, unitType: string) => {
      audioEngine.playSfx('armySelect');
      sendAction('RECRUIT_UNIT', { pid, unitType });
    },
    [sendAction]
  );

  const handleUpdateStrait = useCallback(
    (straitId: string, tollRate: number, isBlockaded: boolean) => {
      audioEngine.playSfx('straitToll');
      sendAction('SET_STRAIT_TOLL', { straitId, tollRate, isBlockaded });
    },
    [sendAction]
  );

  const handleIssueMoveCommand = useCallback(
    (armyId: string, targetPid: number) => {
      audioEngine.playSfx('armyMove');
      sendAction('MOVE_ARMY', { armyId, targetPid });
    },
    [sendAction]
  );

  const handleSaveGame = useCallback(
    async (name?: string) => {
      try {
        const res = await fetch('/api/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        if (data?.success === false) {
          audioEngine.playSfx('error');
          addToast('error', 'Speichern fehlgeschlagen', data.error || 'Unbekannter Fehler.');
        } else {
          audioEngine.playSfx('save');
          addToast('success', 'Spielstand gespeichert', data?.name || name || undefined);
        }
        return data;
      } catch (err: any) {
        audioEngine.playSfx('error');
        const message = err?.message || 'Netzwerkfehler beim Speichern.';
        addToast('error', 'Speichern fehlgeschlagen', message);
        return { success: false, error: message };
      }
    },
    [addToast]
  );

  const handleLoadGame = useCallback(
    async (name: string) => {
      try {
        const res = await fetch('/api/load', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        if (data?.success === false) {
          audioEngine.playSfx('error');
          addToast('error', 'Laden fehlgeschlagen', data.error || 'Unbekannter Fehler.');
        } else {
          audioEngine.playSfx('load');
          addToast('success', 'Spielstand geladen', name);
        }
        return data;
      } catch (err: any) {
        audioEngine.playSfx('error');
        const message = err?.message || 'Netzwerkfehler beim Laden.';
        addToast('error', 'Laden fehlgeschlagen', message);
        return { success: false, error: message };
      }
    },
    [addToast]
  );

  const handleSendChatMessage = useCallback(
    async (text: string) => {
      const token = localStorage.getItem('pax_token');
      if (!token) {
        setIsAuthModalOpen(true);
        return { success: false, error: 'Bitte melde dich zuerst an.' };
      }

      try {
        const res = await fetch('/api/chat/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text, token }),
        });
        if (!res.ok) {
          audioEngine.playSfx('error');
          return { success: false, error: `Serverfehler (HTTP ${res.status})` };
        }
        const data = await res.json();
        if (data?.success === false) {
          audioEngine.playSfx('error');
        }
        return data;
      } catch (err: any) {
        audioEngine.playSfx('error');
        return { success: false, error: err?.message || 'Verbindungsfehler' };
      }
    },
    []
  );

  const handleSelectProvince = useCallback((p: Province | null) => {
    setSelectedProvinceId(p ? p.id : null);
    if (p) setIsRightPanelOpen(false);
  }, []);

  const handleSelectStrait = useCallback((s: Strait | null) => {
    setSelectedStraitId(s ? s.id : null);
  }, []);

  const handleSelectArmy = useCallback((army: Army) => {
    audioEngine.playSfx('armySelect');
    console.log('Selected army:', army);
  }, []);

  const handleOpenSaveLoad = useCallback(() => setIsSaveLoadOpen(true), []);
  const handleCloseSaveLoad = useCallback(() => setIsSaveLoadOpen(false), []);
  const handleOpenNationSelect = useCallback(() => setIsNationSelectOpen(true), []);
  const handleCloseNationSelect = useCallback(() => setIsNationSelectOpen(false), []);
  const handleOpenAuth = useCallback(() => setIsAuthModalOpen(true), []);
  const handleCloseAuth = useCallback(() => setIsAuthModalOpen(false), []);
  const handleCloseProvince = useCallback(() => setSelectedProvinceId(null), []);
  const handleCloseStrait = useCallback(() => setSelectedStraitId(null), []);
  const handleCloseLeftPanel = useCallback(() => setIsLeftPanelOpen(false), []);
  const handleCloseRightPanel = useCallback(() => setIsRightPanelOpen(false), []);
  const handleCloseChat = useCallback(() => setIsChatOpen(false), []);

  const handleToggleLeftPanel = useCallback(() => {
    setIsLeftPanelOpen((prev) => {
      const next = !prev;
      if (next) setIsRightPanelOpen(false);
      return next;
    });
  }, []);

  const handleToggleRightPanel = useCallback(() => {
    setIsRightPanelOpen((prev) => {
      const next = !prev;
      if (next) {
        setSelectedProvinceId(null);
        setIsLeftPanelOpen(false);
      }
      return next;
    });
  }, []);

  const handleToggleChat = useCallback(() => {
    const willOpen = !isChatOpenRef.current;
    setIsChatOpen(willOpen);
    if (willOpen) {
      setUnreadChatCount(0);
    }
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableElement(e.target)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePause();
        return;
      }

      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        handleSetSpeed(Number(e.key));
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        audioEngine.toggleMute();
        return;
      }

      if (e.key === 'Escape') {
        const s = modalStateRef.current;
        if (s.isAuthModalOpen) {
          setIsAuthModalOpen(false);
        } else if (s.isSaveLoadOpen) {
          setIsSaveLoadOpen(false);
        } else if (s.isNationSelectOpen) {
          setIsNationSelectOpen(false);
        } else if (s.selectedStraitId !== null) {
          setSelectedStraitId(null);
        } else if (s.isChatOpen) {
          setIsChatOpen(false);
        } else if (s.selectedProvinceId !== null) {
          setSelectedProvinceId(null);
        } else if (s.isRightPanelOpen) {
          setIsRightPanelOpen(false);
        } else if (s.isLeftPanelOpen) {
          setIsLeftPanelOpen(false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePause, handleSetSpeed]);

  // Audio controls popover element
  const currentTrackTitle = useMemo(() => {
    const active = audioState.tracks.find((t) => t.id === audioState.currentTrackId);
    return active?.title ?? TRACKS[0]?.title ?? '';
  }, [audioState.tracks, audioState.currentTrackId]);

  const handleToggleMute = useCallback(() => audioEngine.toggleMute(), []);
  const handleSetMasterVolume = useCallback((v: number) => audioEngine.setMasterVolume(v), []);
  const handleSetMusicVolume = useCallback((v: number) => audioEngine.setMusicVolume(v), []);
  const handleSetSfxVolume = useCallback((v: number) => audioEngine.setSfxVolume(v), []);
  const handleToggleMusic = useCallback(() => audioEngine.toggleMusic(), []);
  const handleNextTrack = useCallback(() => audioEngine.nextTrack(), []);
  const handlePrevTrack = useCallback(() => audioEngine.prevTrack(), []);
  const handleTestSfx = useCallback(() => audioEngine.playSfx('fanfare'), []);

  const audioControl = useMemo(
    () => (
      <AudioControlPopover
        muted={audioState.muted}
        masterVolume={audioState.masterVolume}
        musicVolume={audioState.musicVolume}
        sfxVolume={audioState.sfxVolume}
        musicPlaying={audioState.musicPlaying}
        currentTrackTitle={currentTrackTitle}
        onToggleMute={handleToggleMute}
        onSetMasterVolume={handleSetMasterVolume}
        onSetMusicVolume={handleSetMusicVolume}
        onSetSfxVolume={handleSetSfxVolume}
        onToggleMusic={handleToggleMusic}
        onNextTrack={handleNextTrack}
        onPrevTrack={handlePrevTrack}
        onTestSfx={handleTestSfx}
      />
    ),
    [
      audioState.muted,
      audioState.masterVolume,
      audioState.musicVolume,
      audioState.sfxVolume,
      audioState.musicPlaying,
      currentTrackTitle,
      handleToggleMute,
      handleSetMasterVolume,
      handleSetMusicVolume,
      handleSetSfxVolume,
      handleToggleMusic,
      handleNextTrack,
      handlePrevTrack,
      handleTestSfx,
    ]
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans">
      {/* Loading Overlay */}
      {isLoading && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 text-amber-300">
          <div className="font-royal text-2xl font-bold tracking-widest mb-3 animate-pulse">
            EUROPEAN DOMINION
          </div>
          <div className="text-sm text-slate-400">
            Lade 3.621 historische Provinzen, Königshäuser & Kartendaten...
          </div>
        </div>
      )}

      {/* Top Navigation Bar */}
      <TopBar
        playerNation={currentPlayerNation}
        date={date}
        isPaused={isPaused}
        speed={speed}
        mapMode={mapMode}
        onSetMapMode={setMapMode}
        onTogglePause={handleTogglePause}
        onSetSpeed={handleSetSpeed}
        onOpenSaveLoad={handleOpenSaveLoad}
        onOpenNationSelect={handleOpenNationSelect}
        currentUser={currentUser}
        onOpenAuth={handleOpenAuth}
        audioControl={audioControl}
      />

      {/* Central Interactive Map Engine (Full Viewport AAA Canvas) */}
      <main className="absolute inset-0 w-full h-full overflow-hidden">
        <MapCanvas
          provinces={provinces}
          nations={nations}
          regions={regions}
          straits={straits}
          armies={armies}
          playerNation={playerNationTag}
          mapMode={mapMode}
          selectedProvince={selectedProvince}
          onSelectProvince={handleSelectProvince}
          onSelectStrait={handleSelectStrait}
          onSelectArmy={handleSelectArmy}
          onIssueMoveCommand={handleIssueMoveCommand}
        />
      </main>

      {/* Province Drawer (conditionally mounted) */}
      {selectedProvince && (
        <ProvinceDrawer
          province={selectedProvince}
          playerNation={currentPlayerNation}
          nations={nations}
          regions={regions}
          constructionQueue={constructionQueue}
          onClose={handleCloseProvince}
          onStartBuild={handleStartBuild}
          onToggleSubsidy={handleToggleSubsidy}
          onRecruitUnit={handleRecruitUnit}
        />
      )}

      {/* Left Panel (Politics, Dynasty, Diplomacy, Missions) */}
      {isLeftPanelOpen && (
        <LeftPanel
          playerNation={currentPlayerNation}
          nations={nations}
          isOpen={isLeftPanelOpen}
          onClose={handleCloseLeftPanel}
        />
      )}

      {/* Right Panel (Economy, Markets, Tech Tree, Straits) */}
      {isRightPanelOpen && (
        <RightPanel
          playerNation={currentPlayerNation}
          straits={straits}
          nations={nations}
          isOpen={isRightPanelOpen}
          onClose={handleCloseRightPanel}
          onSelectStrait={handleSelectStrait}
        />
      )}

      {/* Strategic Strait Modal */}
      {selectedStrait && (
        <StraitModal
          strait={selectedStrait}
          playerNation={currentPlayerNation}
          nations={nations}
          onClose={handleCloseStrait}
          onUpdateStrait={handleUpdateStrait}
        />
      )}

      {/* Nation Selection Modal */}
      {isNationSelectOpen && (
        <NationSelectModal
          isOpen={isNationSelectOpen}
          nations={nations}
          currentNationTag={playerNationTag}
          onClose={handleCloseNationSelect}
          onSelectNation={handleSelectNation}
        />
      )}

      {/* Save / Load Modal */}
      {isSaveLoadOpen && (
        <SaveLoadModal
          isOpen={isSaveLoadOpen}
          onClose={handleCloseSaveLoad}
          onSave={handleSaveGame}
          onLoad={handleLoadGame}
        />
      )}

      {/* Auth Modal (Login / Register / 1-Nation Lock) */}
      {isAuthModalOpen && (
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={handleCloseAuth}
          nations={nations}
          currentUser={currentUser}
          onLoginSuccess={handleLoginSuccess}
          onLogout={handleLogout}
        />
      )}

      {/* Real-time Diplomatic Chat (Docked Above Ticker) */}
      <ChatWidget
        messages={chatMessages}
        currentUser={currentUser}
        nations={nations}
        onSendMessage={handleSendChatMessage}
        onOpenAuth={handleOpenAuth}
        isOpen={isChatOpen}
        onClose={handleCloseChat}
      />

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Bottom Imperial Command Dock */}
      <BottomTicker
        events={events}
        onToggleLeftPanel={handleToggleLeftPanel}
        onToggleRightPanel={handleToggleRightPanel}
        isLeftPanelOpen={isLeftPanelOpen}
        isRightPanelOpen={isRightPanelOpen}
        onToggleChat={handleToggleChat}
        isChatOpen={isChatOpen}
        unreadChatCount={unreadChatCount}
      />
    </div>
  );
}
