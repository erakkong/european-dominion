import React, { useEffect, useState, useCallback } from 'react';
import { Strait, Nation } from '../types';
import { X, Anchor, ShieldAlert, Coins, CheckCircle } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';

interface StraitModalProps {
  strait: Strait | null;
  playerNation: Nation | null;
  nations: Record<string, Nation>;
  onClose: () => void;
  onUpdateStrait: (straitId: string, tollRate: number, isBlockaded: boolean) => void;
}

export const StraitModal: React.FC<StraitModalProps> = ({
  strait,
  playerNation,
  nations,
  onClose,
  onUpdateStrait
}) => {
  const [tollRate, setTollRate] = useState<number>(strait?.tollRateGoldPerShip ?? 0);
  const [isBlockaded, setIsBlockaded] = useState<boolean>(strait?.isBlockaded ?? false);

  useEffect(() => {
    if (!strait) return;
    setTollRate(strait.tollRateGoldPerShip);
    setIsBlockaded(strait.isBlockaded);
  }, [strait?.id, strait?.tollRateGoldPerShip, strait?.isBlockaded]);

  const handleClose = useCallback(() => {
    audioEngine.playSfx('panelClose');
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!strait) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [strait, handleClose]);

  if (!strait) return null;

  const controller = nations[strait.controllingNation];
  const isController = Boolean(playerNation && strait.controllingNation === playerNation.tag);

  const handleSave = () => {
    audioEngine.playSfx('straitToll');
    onUpdateStrait(strait.id, tollRate, isBlockaded);
    onClose();
  };

  const handleToggleBlockade = () => {
    const next = !isBlockaded;
    audioEngine.playSfx(next ? 'cannon' : 'click');
    setIsBlockaded(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label={strait.name}
    >
      <div
        className="w-[520px] max-w-[calc(100vw-2rem)] imperial-panel rounded-lg shadow-2xl border border-amber-500/40 overflow-hidden flex flex-col animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="imperial-header p-4 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="p-2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0">
              <Anchor size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="font-royal font-bold text-amber-300 text-lg leading-tight truncate">{strait.name}</h2>
              <span className="text-xs text-slate-300">
                {strait.type === 'strait' ? 'Strategischer maritimer Engpass (Chokepoint)' : 'Bedeutende Handelswasserstraße'}
              </span>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
            title="Schließen"
            aria-label="Schließen"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          {/* Controlling Nation */}
          <div className="p-3 rounded bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">Kontrollierender Staat:</div>
              <div className="font-bold text-sm text-slate-100 flex items-center gap-2 mt-0.5 truncate">
                {controller?.flag && (
                  <img
                    src={controller.flag}
                    alt="Flagge"
                    className="w-5 h-3.5 object-cover rounded shadow shrink-0"
                    onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                  />
                )}
                <span className="truncate">{controller?.name || 'Niemand'}</span>
              </div>
            </div>

            <div className={`px-2.5 py-1 rounded text-xs font-semibold shrink-0 ${
              isBlockaded
                ? 'bg-rose-950/80 border border-rose-600 text-rose-300'
                : 'bg-emerald-950/80 border border-emerald-600 text-emerald-300'
            }`}>
              {isBlockaded ? 'BLOCKIERT' : 'OFFEN'}
            </div>
          </div>

          {/* Description */}
          <p className="text-slate-300 leading-relaxed bg-slate-950/40 p-3 rounded border border-slate-800/80">
            {strait.description}
          </p>

          {/* Toll rate settings */}
          <div className="p-3 rounded bg-slate-900/80 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                <Coins size={14} className="text-amber-400 shrink-0" />
                Durchfahrtszoll (Sundzoll / Passagegebühr):
              </span>
              <span className="font-mono font-bold text-amber-300 text-sm shrink-0">{tollRate} Taler / Schiff</span>
            </div>

            {isController ? (
              <input
                type="range"
                min="0"
                max="100"
                value={tollRate}
                onChange={e => setTollRate(parseInt(e.target.value, 10))}
                className="w-full accent-amber-500 cursor-pointer"
              />
            ) : (
              <div className="text-[11px] text-slate-400 italic">
                Nur die herrschende Krone ({controller?.name || 'unbekannt'}) kann die Zollsätze verändern.
              </div>
            )}
          </div>

          {/* Blockade control */}
          {isController && (
            <div className="p-3 rounded bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                  <ShieldAlert size={14} className="text-rose-400 shrink-0" />
                  Militärische Seesperre / Blockade
                </div>
                <div className="text-[10px] text-slate-400">
                  Blockiert fremde Kriegsschiffe und stoppt feindlichen Konvoihandel.
                </div>
              </div>

              <button
                onClick={handleToggleBlockade}
                className={`px-3 py-1.5 rounded font-bold transition text-xs shrink-0 ${
                  isBlockaded
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : 'imperial-btn text-slate-300 hover:text-white'
                }`}
              >
                {isBlockaded ? 'Blockade beenden' : 'Blockade verhängen'}
              </button>
            </div>
          )}

          {/* Free passage agreements */}
          <div>
            <div className="font-semibold text-slate-200 mb-1.5 flex items-center gap-1.5">
              <CheckCircle size={13} className="text-emerald-400" />
              Vertragliche Sonderrechte & Freie Durchfahrt:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {strait.freePassageAgreements && strait.freePassageAgreements.length > 0 ? (
                strait.freePassageAgreements.map(tag => (
                  <span key={tag} className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[11px]">
                    {nations[tag] ? nations[tag].name : tag}
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-slate-500 italic">Keine bilateralen Freipassverträge aktiv</span>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="imperial-header p-3 flex items-center justify-end gap-2">
          <button onClick={handleClose} className="imperial-btn text-xs">
            Schließen
          </button>
          {isController && (
            <button onClick={handleSave} className="imperial-btn-gold text-xs">
              Erlass durchsetzen
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
