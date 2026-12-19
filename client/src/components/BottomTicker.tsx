import React from 'react';
import { GameEvent } from '../types';
import { Landmark, TrendingUp, MessageSquare } from 'lucide-react';

interface BottomTickerProps {
  events: GameEvent[];
  onToggleLeftPanel: () => void;
  onToggleRightPanel: () => void;
  isLeftPanelOpen: boolean;
  isRightPanelOpen: boolean;
  onToggleChat: () => void;
  isChatOpen: boolean;
  unreadChatCount: number;
}

export const BottomTicker: React.FC<BottomTickerProps> = ({
  events,
  onToggleLeftPanel,
  onToggleRightPanel,
  isLeftPanelOpen,
  isRightPanelOpen,
  onToggleChat,
  isChatOpen,
  unreadChatCount
}) => {
  const latestEvent = events?.[0] ?? {
    title: 'Der Prager Fenstersturz',
    text: '23.05.1618: Die Gesandten der Stände werfen die kaiserlichen Statthalter aus den Fenstern der Prager Burg. Der Dreißigjährige Krieg bricht aus.',
    date: { year: 1618, month: 5, day: 23 }
  };

  const eventDay = latestEvent?.date?.day ?? 1;
  const eventMonth = latestEvent?.date?.month ?? 1;
  const eventYear = latestEvent?.date?.year ?? 1618;
  const dayStr = String(eventDay).padStart(2, '0');
  const monthStr = String(eventMonth).padStart(2, '0');
  const eventTitle = latestEvent?.title ?? 'Ereignis';
  const eventText = latestEvent?.text ?? '';
  const safeUnread = Math.max(0, unreadChatCount || 0);
  const unreadLabel = safeUnread > 99 ? '99+' : String(safeUnread);

  return (
    <footer className="fixed bottom-0 left-0 right-0 h-[34px] z-40 bg-[#14110f] border-t border-[#4a3c24] flex items-center justify-between gap-2 select-none font-sans-ui pointer-events-auto">
      {/* Left: Flat Tab Buttons */}
      <div className="flex items-stretch h-full shrink-0">
        <button
          type="button"
          onClick={onToggleLeftPanel}
          className={`flex items-center gap-1.5 px-3 h-full text-[12px] font-medium whitespace-nowrap border-r transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#c4a052] ${
            isLeftPanelOpen
              ? 'bg-[#201b17] text-[#e8dec6] border-[#4a3c24] shadow-[inset_0_2px_0_#c4a052]'
              : 'bg-transparent text-[#c2b49a] border-[#2b241a] hover:bg-[#191512] hover:text-[#e8dec6]'
          }`}
          title="Staatsrat, Verwaltung & Gesetze"
          aria-label="Staatsrat öffnen oder schließen"
          aria-pressed={isLeftPanelOpen}
        >
          <Landmark
            size={13}
            className={isLeftPanelOpen ? 'text-[#c4a052]' : 'text-[#8a7d66]'}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Staatsrat</span>
        </button>

        <button
          type="button"
          onClick={onToggleRightPanel}
          className={`flex items-center gap-1.5 px-3 h-full text-[12px] font-medium whitespace-nowrap border-r transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#c4a052] ${
            isRightPanelOpen
              ? 'bg-[#201b17] text-[#e8dec6] border-[#4a3c24] shadow-[inset_0_2px_0_#c4a052]'
              : 'bg-transparent text-[#c2b49a] border-[#2b241a] hover:bg-[#191512] hover:text-[#e8dec6]'
          }`}
          title="Handel, Finanzen & Forschung"
          aria-label="Handel & Forschung öffnen oder schließen"
          aria-pressed={isRightPanelOpen}
        >
          <TrendingUp
            size={13}
            className={isRightPanelOpen ? 'text-[#c4a052]' : 'text-[#8a7d66]'}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Handel &amp; Forschung</span>
          <span className="sm:hidden">Handel</span>
        </button>
      </div>

      {/* Center: Minimal Single-Line Dispatch Strip */}
      <div
        className="flex-1 min-w-0 flex items-center justify-center gap-2 px-2 overflow-hidden text-[11px]"
        title={`${eventTitle}${eventText ? `: ${eventText}` : ''}`}
      >
        <span className="tabular-nums text-[#8a7d66] font-medium shrink-0 whitespace-nowrap">
          {dayStr}.{monthStr}.{eventYear}
        </span>

        <span className="text-[#4a3c24] shrink-0" aria-hidden="true">·</span>

        <span className="text-[#e8dec6] font-medium shrink-0 truncate max-w-[140px] sm:max-w-[200px] md:max-w-[260px]">
          {eventTitle}
        </span>

        {eventText && (
          <span className="text-[#8a7d66] truncate min-w-0 hidden md:inline">
            {eventText}
          </span>
        )}
      </div>

      {/* Right: Compact Chat Button (Depeschen) */}
      <div className="flex items-stretch h-full shrink-0">
        <button
          type="button"
          onClick={onToggleChat}
          className={`flex items-center gap-1.5 px-3 h-full text-[12px] font-medium whitespace-nowrap border-l transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#c4a052] ${
            isChatOpen
              ? 'bg-[#201b17] text-[#e8dec6] border-[#4a3c24] shadow-[inset_0_2px_0_#c4a052]'
              : 'bg-transparent text-[#c2b49a] border-[#2b241a] hover:bg-[#191512] hover:text-[#e8dec6]'
          }`}
          title={
            safeUnread > 0 && !isChatOpen
              ? `Depeschen (${safeUnread} ungelesen)`
              : 'Depeschen öffnen / schließen'
          }
          aria-label={
            safeUnread > 0 && !isChatOpen
              ? `Depeschen öffnen, ${safeUnread} ungelesene Nachrichten`
              : 'Depeschen öffnen oder schließen'
          }
          aria-pressed={isChatOpen}
        >
          <MessageSquare
            size={13}
            className={isChatOpen ? 'text-[#c4a052]' : 'text-[#8a7d66]'}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Depeschen</span>
          {safeUnread > 0 && !isChatOpen && (
            <span className="px-1.5 py-0.5 leading-none rounded-[2px] bg-[#c4544a] text-[#e8dec6] tabular-nums font-semibold text-[10px]">
              {unreadLabel}
            </span>
          )}
        </button>
      </div>
    </footer>
  );
};
