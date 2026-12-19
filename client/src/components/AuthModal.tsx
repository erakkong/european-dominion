import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Nation, User } from '../types';
import { audioEngine } from '../audio/AudioEngine';
import { Crown, Shield, Lock, X, Check, ShieldAlert, Scroll, Search } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  nations: Record<string, Nation>;
  currentUser: User | null;
  onLoginSuccess: (user: User, token: string) => void;
  onLogout: () => void;
}

export const AuthModal = React.memo<AuthModalProps>(({
  isOpen,
  onClose,
  nations,
  currentUser,
  onLoginSuccess,
  onLogout
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [selectedNation, setSelectedNation] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [claimedNations, setClaimedNations] = useState<Record<string, string>>({});

  const handleClose = useCallback(() => {
    setError(null);
    onClose();
  }, [onClose]);

  const handleLogoutClick = useCallback(() => {
    audioEngine.playSfx('clickSecondary');
    onLogout();
  }, [onLogout]);

  // Fetch claimed nations whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    let cancelled = false;
    fetch('/api/auth/claimed-nations')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data === 'object') {
          setClaimedNations(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Escape key handler
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  const sortedNations = useMemo(
    () => Object.values(nations).sort((a, b) => b.provincesCount - a.provincesCount),
    [nations]
  );

  const filteredNations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return sortedNations;
    return sortedNations.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.tag.toLowerCase().includes(q)
    );
  }, [sortedNations, searchTerm]);

  if (!isOpen) return null;

  const parseJsonSafely = async (res: Response) => {
    try {
      return await res.json();
    } catch {
      return null;
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await parseJsonSafely(res);
      if (!res.ok || !data?.success) {
        audioEngine.playSfx('error');
        setError(data?.error || 'Anmeldung fehlgeschlagen.');
      } else {
        audioEngine.playSfx('fanfare');
        localStorage.setItem('pax_token', data.token);
        localStorage.setItem('pax_user', JSON.stringify(data.user));
        onLoginSuccess(data.user, data.token);
        handleClose();
      }
    } catch {
      audioEngine.playSfx('error');
      setError('Verbindung zum Reichsarchiv fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedNation) {
      audioEngine.playSfx('error');
      setError('Bitte wähle eine freie Nation für dein Herrscherhaus aus.');
      return;
    }
    setLoading(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, nationTag: selectedNation })
      });
      const data = await parseJsonSafely(res);
      if (!res.ok || !data?.success) {
        audioEngine.playSfx('error');
        setError(data?.error || 'Registrierung fehlgeschlagen.');
      } else {
        audioEngine.playSfx('fanfare');
        localStorage.setItem('pax_token', data.token);
        localStorage.setItem('pax_user', JSON.stringify(data.user));
        onLoginSuccess(data.user, data.token);
        handleClose();
      }
    } catch {
      audioEngine.playSfx('error');
      setError('Verbindung zum Reichsarchiv fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      onWheel={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0a0806]/80 p-4 overscroll-contain"
    >
      <div className="w-full max-w-[480px] max-h-[88vh] px-panel rounded-[2px] bg-[#191512] border border-[#6e5932] shadow-2xl overflow-hidden flex flex-col text-[#e8dec6] font-sans-ui">
        {/* Header */}
        <div className="px-header px-4 py-2.5 flex items-center justify-between bg-[#14110f] border-b border-[#6e5932] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Crown size={16} className="text-[#c4a052] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="auth-modal-title"
                className="font-royal font-semibold text-[14px] text-[#e8dec6] leading-tight truncate"
              >
                {currentUser ? 'Herrscherurkunde & Profil' : 'Kaiserliches Reichsregister'}
              </h2>
              <span className="text-[11px] font-sans-ui text-[#8a7d66] leading-tight block mt-0.5 truncate">
                {currentUser ? `Angemeldet als ${currentUser.username}` : 'Legitimation der europäischen Herrscher'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="px-btn p-1 rounded-[2px] text-[#8a7d66] hover:text-[#e8dec6] border border-transparent hover:border-[#6e5932] transition-colors shrink-0"
            title="Schließen"
            aria-label="Dialog schließen"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        {/* Logged in state */}
        {currentUser ? (
          <div className="p-4 space-y-4 overflow-y-auto overscroll-contain bg-[#191512]">
            <div className="p-4 rounded-[2px] bg-[#14110f] border border-[#6e5932]/70 text-center space-y-2">
              <div className="w-9 h-9 mx-auto rounded-[2px] bg-[#0f0c0a] border border-[#6e5932] flex items-center justify-center">
                {currentUser.role === 'admin' ? (
                  <Crown size={18} className="text-[#c4a052]" aria-hidden="true" />
                ) : (
                  <Shield size={18} className="text-[#c2b49a]" aria-hidden="true" />
                )}
              </div>
              <h3 className="font-royal font-semibold text-[14px] text-[#e8dec6]">
                {currentUser.username}
              </h3>
              <p className="text-xs text-[#c2b49a] font-sans-ui tabular-nums">
                Rolle: <strong className="text-[#c4a052] uppercase font-medium">{currentUser.role}</strong>
                {currentUser.nationTag && (
                  <span>
                    {' · '}Nation: <strong className="text-[#e8dec6]">{nations[currentUser.nationTag]?.name || currentUser.nationTag}</strong>
                  </span>
                )}
              </p>
              {currentUser.role === 'admin' && (
                <div className="p-2 rounded-[2px] bg-[#0f0c0a] border border-[#6e5932]/50 text-[#c2b49a] text-[11px] font-sans-ui mt-2">
                  Administrator-Rechte aktiv: Jede Nation kann frei gewählt und gesteuert werden.
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleLogoutClick}
                className="px-btn px-3 py-1.5 rounded-[2px] bg-[#2a1412] border border-[#c4544a]/70 text-[#e8c2be] hover:border-[#c4544a] font-sans-ui text-xs font-medium transition-colors"
              >
                Abmelden
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="px-btn-primary px-4 py-1.5 rounded-[2px] bg-[#6e5932] hover:bg-[#c4a052] text-[#0f0c0a] font-sans-ui text-xs font-semibold transition-colors"
              >
                Zum Reich
              </button>
            </div>
          </div>
        ) : (
          /* Login / Register Tabs */
          <div className="flex flex-col flex-1 overflow-hidden">
            {/* Tab Navigation */}
            <div className="px-tabs flex border-b border-[#6e5932] bg-[#0f0c0a] text-xs font-sans-ui shrink-0">
              <button
                type="button"
                onClick={() => { setTab('login'); setError(null); }}
                className={`flex-1 py-2 font-medium flex items-center justify-center gap-1.5 transition-colors border-b-2 ${
                  tab === 'login'
                    ? 'text-[#c4a052] border-[#c4a052] bg-[#191512]'
                    : 'text-[#8a7d66] border-transparent hover:text-[#e8dec6] hover:bg-[#14110f]'
                }`}
              >
                <Lock size={12} aria-hidden="true" />
                <span>Anmelden</span>
              </button>
              <button
                type="button"
                onClick={() => { setTab('register'); setError(null); }}
                className={`flex-1 py-2 font-medium flex items-center justify-center gap-1.5 transition-colors border-b-2 ${
                  tab === 'register'
                    ? 'text-[#c4a052] border-[#c4a052] bg-[#191512]'
                    : 'text-[#8a7d66] border-transparent hover:text-[#e8dec6] hover:bg-[#14110f]'
                }`}
              >
                <Scroll size={12} aria-hidden="true" />
                <span>Neues Herrscherhaus</span>
              </button>
            </div>

            {/* Form Area */}
            <div className="p-4 flex-1 overflow-y-auto overscroll-contain space-y-3.5 bg-[#191512]">
              {error && (
                <div
                  className="px-3 py-2 rounded-[2px] bg-[#2a1412] border border-[#c4544a]/70 text-[#e8c2be] text-xs font-sans-ui flex items-center gap-2"
                  role="alert"
                >
                  <ShieldAlert size={14} className="shrink-0 text-[#c4544a]" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {tab === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="auth-login-username"
                      className="text-[11px] font-sans-ui font-medium text-[#c2b49a] block"
                    >
                      Herrscher- / Benutzername
                    </label>
                    <input
                      id="auth-login-username"
                      type="text"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Dein Benutzername"
                      className="px-input w-full px-2.5 py-1.5 rounded-[2px] bg-[#0f0c0a] border border-[#6e5932]/70 focus:border-[#c4a052] outline-none text-[#e8dec6] placeholder:text-[#8a7d66] font-sans-ui text-xs"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="auth-login-password"
                      className="text-[11px] font-sans-ui font-medium text-[#c2b49a] block"
                    >
                      Passwort
                    </label>
                    <input
                      id="auth-login-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="px-input w-full px-2.5 py-1.5 rounded-[2px] bg-[#0f0c0a] border border-[#6e5932]/70 focus:border-[#c4a052] outline-none text-[#e8dec6] placeholder:text-[#8a7d66] font-sans-ui text-xs"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="px-btn-primary w-full py-2 rounded-[2px] bg-[#6e5932] hover:bg-[#c4a052] text-[#0f0c0a] font-sans-ui font-semibold text-xs transition-colors disabled:opacity-50"
                  >
                    {loading ? 'Siegel wird geprüft...' : 'Im Reichsregister anmelden'}
                  </button>
                </form>
              ) : (
                /* Registration with 1-Nation selection */
                <form onSubmit={handleRegister} className="space-y-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="auth-register-username"
                      className="text-[11px] font-sans-ui font-medium text-[#c2b49a] block"
                    >
                      Herrschername
                    </label>
                    <input
                      id="auth-register-username"
                      type="text"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="z.B. König_Christian, Sultan, Kaiser"
                      className="px-input w-full px-2.5 py-1.5 rounded-[2px] bg-[#0f0c0a] border border-[#6e5932]/70 focus:border-[#c4a052] outline-none text-[#e8dec6] placeholder:text-[#8a7d66] font-sans-ui text-xs"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="auth-register-password"
                      className="text-[11px] font-sans-ui font-medium text-[#c2b49a] block"
                    >
                      Passwort festlegen
                    </label>
                    <input
                      id="auth-register-password"
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mindestens 4 Zeichen"
                      className="px-input w-full px-2.5 py-1.5 rounded-[2px] bg-[#0f0c0a] border border-[#6e5932]/70 focus:border-[#c4a052] outline-none text-[#e8dec6] placeholder:text-[#8a7d66] font-sans-ui text-xs"
                      required
                    />
                  </div>

                  {/* Nation selection (1 Nation per User) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-sans-ui font-medium text-[#c2b49a]">
                        Wähle deine Nation (1 Nation pro Spieler)
                      </span>
                      <span className="text-[10px] text-[#8a7d66] font-sans-ui truncate">
                        {selectedNation ? `Gewählt: ${nations[selectedNation]?.name}` : 'Keine gewählt'}
                      </span>
                    </div>

                    <div className="relative">
                      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8a7d66] pointer-events-none" aria-hidden="true" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Nation suchen (z.B. Preußen, Schweden, Spanien)"
                        className="px-input w-full pl-8 pr-3 py-1.5 rounded-[2px] bg-[#0f0c0a] border border-[#6e5932]/70 focus:border-[#c4a052] outline-none text-[#e8dec6] placeholder:text-[#8a7d66] font-sans-ui text-xs"
                      />
                    </div>

                    <div className="max-h-48 overflow-y-auto overscroll-contain rounded-[2px] bg-[#14110f] border border-[#6e5932]/50 divide-y divide-[#6e5932]/25">
                      {filteredNations.length === 0 ? (
                        <div className="py-6 text-center text-xs text-[#8a7d66] font-sans-ui">
                          Keine Nation für „{searchTerm}“ gefunden.
                        </div>
                      ) : (
                        filteredNations.map((nat) => {
                          const isClaimed = !!claimedNations[nat.tag];
                          const claimedBy = claimedNations[nat.tag];
                          const isSelected = selectedNation === nat.tag;

                          return (
                            <button
                              key={nat.tag}
                              type="button"
                              disabled={isClaimed}
                              onClick={() => {
                                if (!isClaimed) {
                                  audioEngine.playSfx('click');
                                  setSelectedNation(nat.tag);
                                }
                              }}
                              className={`w-full text-left px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs font-sans-ui transition-colors ${
                                isClaimed
                                  ? 'opacity-45 cursor-not-allowed bg-[#1b1211]'
                                  : isSelected
                                  ? 'bg-[#261f17] text-[#c4a052] border-l-2 border-l-[#c4a052] cursor-pointer'
                                  : 'hover:bg-[#1e1914] cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {nat.flag && (
                                  <img
                                    src={nat.flag}
                                    alt={`${nat.name} Flagge`}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-6 h-4 object-cover rounded-[1px] border border-[#6e5932]/60 shrink-0 bg-[#0f0c0a]"
                                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                                  />
                                )}
                                <div className="truncate flex items-baseline gap-2">
                                  <span className={`font-medium ${isSelected ? 'text-[#c4a052]' : 'text-[#e8dec6]'}`}>
                                    {nat.name}
                                  </span>
                                  <span className="text-[10px] text-[#8a7d66] tabular-nums">
                                    {nat.provincesCount} Provinzen
                                  </span>
                                </div>
                              </div>

                              {isClaimed ? (
                                <span className="text-[10px] font-sans-ui text-[#c4544a] font-medium shrink-0">
                                  Belegt ({claimedBy})
                                </span>
                              ) : isSelected ? (
                                <span className="flex items-center gap-1 text-[10px] text-[#c4a052] font-semibold shrink-0">
                                  <Check size={11} aria-hidden="true" /> Gewählt
                                </span>
                              ) : (
                                <span className="text-[10px] text-[#6ea36a] font-sans-ui shrink-0">
                                  Frei
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !selectedNation}
                    className="px-btn-primary w-full py-2 rounded-[2px] bg-[#6e5932] hover:bg-[#c4a052] text-[#0f0c0a] font-sans-ui font-semibold text-xs transition-colors disabled:opacity-50"
                  >
                    {loading ? 'Herrscherhaus wird eingetragen...' : 'Herrscherhaus gründen & Starten'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
AuthModal.displayName = 'AuthModal';
