import React, { useEffect, useState, useCallback } from 'react';
import { Strait, Nation } from '../types';
import { X, Anchor } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label={strait.name}
    >
      <div
        className="px-panel w-[460px] max-w-[calc(100vw-2rem)] bg-[#191512] border border-[#6e5932] rounded-[2px] overflow-hidden flex flex-col animate-fade-in font-sans-ui text-[#e8dec6] select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 40px Header */}
        <div className="px-header h-10 px-3 flex items-center justify-between gap-2 bg-[#14110f] border-b border-[#6e5932] shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Anchor size={14} className="text-[#c4a052]/80 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-royal font-semibold text-[#e8dec6] text-[13px] leading-tight truncate">
                {strait.name}
              </h2>
              <span className="text-[10px] text-[#8a7d66] leading-none block truncate">
                {strait.type === 'strait' ? 'Meerenge' : 'Handelswasserstraße'}
              </span>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[#8a7d66] hover:text-[#e8dec6] hover:bg-[#241e19] transition-colors shrink-0"
            title="Schließen"
            aria-label="Schließen"
          >
            <X size={14} />
          </button>
        </div>

        {/* Body */}
        <div className="text-[11px] divide-y divide-[#2a231c]">
          {/* Controller row + status badge */}
          <div className="px-row px-3 py-2 flex items-center justify-between gap-2 bg-[#14110f]/60">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[10px] uppercase tracking-wider text-[#8a7d66] shrink-0">Kontrolle</span>
              <span className="flex items-center gap-1.5 text-[#e8dec6] font-medium truncate">
                {controller?.flag && (
                  <img
                    src={controller.flag}
                    alt="Flagge"
                    className="w-5 h-3.5 object-cover rounded-[1px] shrink-0"
                    onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                  />
                )}
                <span className="truncate">{controller?.name || 'Niemand'}</span>
              </span>
            </div>

            <span
              className={`px-2 py-0.5 rounded-[2px] text-[10px] font-medium border shrink-0 ${
                isBlockaded
                  ? 'bg-[#2a1614] border-[#c4544a]/60 text-[#d4827a]'
                  : 'bg-[#1a2419] border-[#6ea36a]/60 text-[#9fc49a]'
              }`}
            >
              {isBlockaded ? 'Blockiert' : 'Offen'}
            </span>
          </div>

          {/* Description */}
          {strait.description && (
            <div className="px-3 py-2 text-[#c2b49a] leading-snug">
              {strait.description}
            </div>
          )}

          {/* Toll rate slider */}
          <div className="px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#c2b49a]">Durchfahrtszoll</span>
              <span className="tabular-nums font-medium text-[#c4a052]">
                {tollRate} ₳ / Schiff
              </span>
            </div>

            {isController ? (
              <input
                type="range"
                min="0"
                max="100"
                value={tollRate}
                onChange={e => setTollRate(parseInt(e.target.value, 10))}
                className="px-slider w-full cursor-pointer accent-[#c4a052]"
                aria-label="Durchfahrtszoll"
              />
            ) : (
              <div className="text-[10px] text-[#8a7d66]">
                Nur {controller?.name || 'die kontrollierende Macht'} kann den Zollsatz ändern.
              </div>
            )}
          </div>

          {/* Blockade control */}
          {isController && (
            <div className="px-row px-3 py-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[#e8dec6]">Seesperre & Blockade</div>
                <div className="text-[10px] text-[#8a7d66]">
                  Sperrt fremde Schiffe und feindlichen Handel.
                </div>
              </div>

              <button
                onClick={handleToggleBlockade}
                className={
                  isBlockaded
                    ? 'px-btn px-btn-danger px-2.5 py-1 rounded-[2px] border border-[#c4544a] bg-[#2a1614] text-[#e0938b] hover:bg-[#381d1a] text-[10px] font-medium shrink-0 transition-colors'
                    : 'px-btn px-2.5 py-1 rounded-[2px] border border-[#6e5932] bg-[#14110f] text-[#e8dec6] hover:border-[#c4a052] hover:bg-[#241e19] text-[10px] font-medium shrink-0 transition-colors'
                }
              >
                {isBlockaded ? 'Aufheben' : 'Blockieren'}
              </button>
            </div>
          )}

          {/* Free passage agreements */}
          <div className="px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[#8a7d66] mb-1.5">
              Freie Durchfahrt
            </div>
            <div className="flex flex-wrap gap-1">
              {strait.freePassageAgreements && strait.freePassageAgreements.length > 0 ? (
                strait.freePassageAgreements.map(tag => (
                  <span
                    key={tag}
                    className="px-1.5 py-0.5 rounded-[2px] bg-[#14110f] border border-[#3a3026] text-[#c2b49a] text-[10px]"
                  >
                    {nations[tag] ? nations[tag].name : tag}
                  </span>
                ))
              ) : (
                <span className="text-[10px] text-[#8a7d66]">Keine aktiven Verträge</span>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-footer px-3 py-2 bg-[#14110f] border-t border-[#3a3026] flex items-center justify-end gap-2 shrink-0">
          <button
            onClick={handleClose}
            className="px-btn px-3 py-1 rounded-[2px] border border-[#6e5932] bg-[#14110f] text-[#c2b49a] hover:border-[#c4a052] hover:text-[#e8dec6] text-[11px] font-medium transition-colors"
          >
            Schließen
          </button>
          {isController && (
            <button
              onClick={handleSave}
              className="px-btn px-btn-active px-3 py-1 rounded-[2px] border border-[#c4a052] bg-[#2a2216] text-[#e8dec6] hover:bg-[#382d1d] text-[11px] font-medium transition-colors"
            >
              Erlass durchsetzen
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
