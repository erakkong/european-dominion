import React, { useState, useEffect, useRef, useCallback } from 'react';
import { audioEngine } from '../audio/AudioEngine';
import { X, Save, Upload, CheckCircle, AlertCircle } from 'lucide-react';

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
        setStatusMsg(`Spielstand '${res.saveName}' erfolgreich gespeichert!`);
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
        setStatusMsg(`Spielstand '${name}' erfolgreich geladen!`);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overscroll-contain"
    >
      <div className="w-[500px] max-w-[95vw] max-h-[90vh] pax-panel rounded-lg shadow-2xl border border-amber-500/40 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150">
        <div className="pax-header p-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Save size={18} className="text-amber-400" />
            <h2 id="save-load-modal-title" className="font-royal font-bold text-amber-300 text-base">
              Spielstand Speichern & Laden
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition"
            aria-label="Dialog schließen"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs overflow-y-auto overscroll-contain">
          {/* New Save Form */}
          <form onSubmit={handleSave} className="p-3 rounded bg-slate-900/80 border border-slate-800 space-y-2">
            <label htmlFor="save-name-input" className="font-semibold text-slate-200 block">
              Neuen Spielstand anlegen:
            </label>
            <div className="flex gap-2">
              <input
                id="save-name-input"
                type="text"
                placeholder="Name des Spielstands (z.B. Schweden_1618_Kriegsausbruch)"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                disabled={isBusy}
                className="flex-1 px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 placeholder-slate-500 text-xs focus:outline-none focus:border-amber-400 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isBusy}
                className="pax-btn-gold text-xs px-3 disabled:opacity-50"
              >
                {isSaving ? 'Speichert...' : 'Speichern'}
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="p-2.5 rounded bg-rose-950/60 border border-rose-500/50 text-rose-300 flex items-center gap-2" role="alert">
              <AlertCircle size={14} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="p-2.5 rounded bg-emerald-950/60 border border-emerald-500/50 text-emerald-300 flex items-center gap-2">
              <CheckCircle size={14} className="shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* Saves List */}
          <div className="space-y-2">
            <span className="font-semibold text-slate-300 uppercase tracking-wider text-[11px] block">
              Vorhandene Spielstände ({saves.length}):
            </span>

            <div className="max-h-56 overflow-y-auto overscroll-contain space-y-1.5 pr-1">
              {isLoadingSaves ? (
                <div className="text-slate-400 italic p-3 text-center bg-slate-950/40 rounded border border-slate-800">
                  Lade Spielstände...
                </div>
              ) : saves.length === 0 ? (
                <div className="text-slate-500 italic p-3 text-center bg-slate-950/40 rounded border border-slate-800">
                  Noch keine gespeicherten Spielstände vorhanden.
                </div>
              ) : (
                saves.map((s) => {
                  const isThisLoading = loadingSaveName === s.name;
                  return (
                    <div
                      key={s.name}
                      className="p-2.5 rounded bg-slate-900/80 border border-slate-800 hover:border-slate-700 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100 text-xs truncate">{s.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(s.modified).toLocaleString('de-DE')} · {Math.round(s.size / 1024)} KB
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleLoad(s.name)}
                        className="pax-btn flex items-center gap-1.5 text-xs py-1 px-2.5 text-amber-300 border-amber-500/40 hover:bg-amber-500/20 disabled:opacity-50 shrink-0"
                      >
                        <Upload size={12} />
                        <span>{isThisLoading ? 'Lädt...' : 'Laden'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="pax-header p-3 flex justify-end shrink-0">
          <button type="button" onClick={handleClose} className="pax-btn text-xs">
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
});
SaveLoadModal.displayName = 'SaveLoadModal';
