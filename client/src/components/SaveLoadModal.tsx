import React, { useState, useEffect, useRef, useCallback } from 'react';
import { audioEngine } from '../audio/AudioEngine';
import { X, Save, FolderOpen, CheckCircle, AlertCircle } from 'lucide-react';

interface SaveLoadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (name?: string) => Promise<any>;
  onLoad: (name: string) => Promise<any>;
}

export const SaveLoadModal = React.memo<SaveLoadModalProps>(({
  isOpen,
  onClose,
  onSave,
  onLoad
}) => {
  const [saveName, setSaveName] = useState('');
  const [saves, setSaves] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoadingSaves, setIsLoadingSaves] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadingSaveName, setLoadingSaveName] = useState<string | null>(null);

  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearCloseTimer();
    };
  }, [clearCloseTimer]);

  const handleClose = useCallback(() => {
    clearCloseTimer();
    audioEngine.playSfx('panelClose');
    onClose();
  }, [clearCloseTimer, onClose]);

  const fetchSaves = useCallback(async () => {
    setIsLoadingSaves(true);
    try {
      const res = await fetch('/api/saves');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      setSaves(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
      setErrorMsg('Spielstände konnten nicht geladen werden.');
    } finally {
      setIsLoadingSaves(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      clearCloseTimer();
      setStatusMsg('');
      setErrorMsg('');
      void fetchSaves();
    }
  }, [isOpen, clearCloseTimer, fetchSaves]);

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

  if (!isOpen) return null;

  const isBusy = isSaving || loadingSaveName !== null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg('');
    setStatusMsg('');
    setIsSaving(true);
    try {
      const res = await onSave(saveName.trim() || undefined);
      if (res?.success) {
        audioEngine.playSfx('save');
        setStatusMsg(`Spielstand '${res.saveName}' erfolgreich gespeichert.`);
        setSaveName('');
        await fetchSaves();
      } else {
        audioEngine.playSfx('error');
        setErrorMsg(res?.error || 'Speichern fehlgeschlagen.');
      }
    } catch {
      audioEngine.playSfx('error');
      setErrorMsg('Verbindungsfehler beim Speichern.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoad = async (name: string) => {
    if (isBusy) return;
    setErrorMsg('');
    setStatusMsg('');
    setLoadingSaveName(name);
    try {
      const res = await onLoad(name);
      if (res?.success) {
        audioEngine.playSfx('load');
        setStatusMsg(`Spielstand '${name}' erfolgreich geladen.`);
        clearCloseTimer();
        closeTimerRef.current = window.setTimeout(() => {
          closeTimerRef.current = null;
          onClose();
        }, 1000);
      } else {
        audioEngine.playSfx('error');
        setErrorMsg(res?.error || `Spielstand '${name}' konnte nicht geladen werden.`);
      }
    } catch {
      audioEngine.playSfx('error');
      setErrorMsg('Verbindungsfehler beim Laden des Spielstands.');
    } finally {
      setLoadingSaveName(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-load-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      onWheel={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0806]/80 p-4 overscroll-contain"
    >
      <div className="w-[520px] max-w-[95vw] max-h-[88vh] px-panel rounded-[2px] bg-[#191512] border border-[#6e5932] shadow-2xl overflow-hidden flex flex-col font-sans-ui">
        {/* Header */}
        <div className="px-header px-4 py-2.5 flex items-center justify-between shrink-0 bg-[#14110f] border-b border-[#6e5932]">
          <div className="flex items-center gap-2">
            <Save size={15} className="text-[#c4a052] shrink-0" aria-hidden="true" />
            <h2
              id="save-load-modal-title"
              className="font-royal font-semibold text-[#e8dec6] text-[14px] leading-tight"
            >
              Spielstand Speichern &amp; Laden
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="px-btn p-1 rounded-[2px] text-[#8a7d66] hover:text-[#e8dec6] border border-transparent hover:border-[#6e5932] transition-colors shrink-0"
            aria-label="Dialog schließen"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5 text-xs overflow-y-auto overscroll-contain bg-[#191512] font-sans-ui">
          {/* New Save Form */}
          <form onSubmit={handleSave} className="p-3 rounded-[2px] bg-[#14110f] border border-[#6e5932]/60 space-y-2">
            <label htmlFor="save-name-input" className="text-[11px] font-medium text-[#c2b49a] block">
              Neuen Spielstand anlegen
            </label>
            <div className="flex gap-2">
              <input
                id="save-name-input"
                type="text"
                placeholder="Name des Spielstands (z.B. Schweden_1618_Kriegsausbruch)"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                disabled={isBusy}
                className="px-input flex-1 px-2.5 py-1.5 rounded-[2px] bg-[#0f0c0a] border border-[#6e5932]/70 text-[#e8dec6] placeholder:text-[#8a7d66] text-xs font-sans-ui focus:outline-none focus:border-[#c4a052] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isBusy}
                className="px-btn-primary text-xs font-sans-ui font-semibold px-3 py-1.5 rounded-[2px] bg-[#6e5932] hover:bg-[#c4a052] text-[#0f0c0a] transition-colors whitespace-nowrap disabled:opacity-50 shrink-0"
              >
                {isSaving ? 'Speichert...' : 'Speichern'}
              </button>
            </div>
          </form>

          {errorMsg && (
            <div
              className="px-3 py-2 rounded-[2px] bg-[#2a1412] border border-[#c4544a]/70 text-[#e8c2be] flex items-center gap-2 text-xs font-sans-ui"
              role="alert"
            >
              <AlertCircle size={14} className="text-[#c4544a] shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="px-3 py-2 rounded-[2px] bg-[#142214] border border-[#6ea36a]/70 text-[#c9e0c7] flex items-center gap-2 text-xs font-sans-ui">
              <CheckCircle size={14} className="text-[#6ea36a] shrink-0" aria-hidden="true" />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* Saves Ledger */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-0.5">
              <span className="font-medium text-[#c2b49a] uppercase tracking-wider text-[10px]">
                Vorhandene Spielstände
              </span>
              <span className="text-[11px] text-[#8a7d66] tabular-nums">
                {saves.length}
              </span>
            </div>

            <div className="max-h-60 overflow-y-auto overscroll-contain bg-[#14110f] border border-[#6e5932]/50 rounded-[2px] divide-y divide-[#6e5932]/25">
              {isLoadingSaves ? (
                <div className="text-[#8a7d66] p-4 text-center text-xs">
                  Lade Spielstände...
                </div>
              ) : saves.length === 0 ? (
                <div className="text-[#8a7d66] p-4 text-center text-xs">
                  Noch keine gespeicherten Spielstände vorhanden.
                </div>
              ) : (
                saves.map((s) => {
                  const isThisLoading = loadingSaveName === s.name;
                  return (
                    <div
                      key={s.name}
                      className="px-3 py-2 hover:bg-[#1e1914] transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#e8dec6] text-xs truncate">
                          {s.name}
                        </div>
                        <div className="text-[10px] text-[#8a7d66] tabular-nums mt-0.5">
                          {new Date(s.modified).toLocaleString('de-DE')} · {Math.round(s.size / 1024)} KB
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleLoad(s.name)}
                        className="px-btn flex items-center gap-1.5 text-xs font-sans-ui py-1 px-2.5 rounded-[2px] bg-[#191512] text-[#e8dec6] border border-[#6e5932] hover:border-[#c4a052] transition-colors disabled:opacity-50 shrink-0"
                      >
                        <FolderOpen size={12} className="text-[#c4a052]" aria-hidden="true" />
                        <span>{isThisLoading ? 'Lädt...' : 'Laden'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-footer px-4 py-2 flex justify-end shrink-0 bg-[#14110f] border-t border-[#6e5932]">
          <button
            type="button"
            onClick={handleClose}
            className="px-btn text-xs font-sans-ui px-3 py-1 rounded-[2px] bg-[#191512] border border-[#6e5932] text-[#e8dec6] hover:border-[#c4a052] transition-colors"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
});
SaveLoadModal.displayName = 'SaveLoadModal';
