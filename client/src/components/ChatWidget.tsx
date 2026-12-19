import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChatMessage, User, Nation } from '../types';
import { audioEngine } from '../audio/AudioEngine';
import { Send, X, Lock, Scroll } from 'lucide-react';

interface ChatWidgetProps {
  messages: ChatMessage[];
  currentUser: User | null;
  nations: Record<string, Nation>;
  onSendMessage: (text: string) => Promise<{ success: boolean; error?: string }>;
  onOpenAuth: () => void;
  isOpen: boolean;
  onClose: () => void;
}

interface ChatMessageItemProps {
  msg: ChatMessage;
  isMe: boolean;
}

const ChatMessageItem = React.memo<ChatMessageItemProps>(({ msg, isMe }) => {
  const isAdmin = msg.role === 'admin';
  const isSystem = msg.role === 'system';

  const barColor = isAdmin
    ? '#c4a052'
    : isSystem
    ? '#8a7d66'
    : msg.nationColor || '#6e5932';

  const tagLabel = isAdmin
    ? 'ADM'
    : isSystem
    ? 'SYS'
    : msg.nationTag || msg.nationName || '—';

  const rowBg = isAdmin
    ? 'bg-[#211b13]'
    : isMe
    ? 'bg-[#1d1813]'
    : isSystem
    ? 'bg-[#110f0d]'
    : 'bg-[#14110f]';

  return (
    <div
      className={`px-2.5 py-1.5 border-l-2 border-b border-b-[#6e5932]/20 ${rowBg} font-sans-ui text-[11px] leading-snug break-words`}
      style={{ borderLeftColor: barColor }}
    >
      <div className="whitespace-pre-wrap">
        <span className="text-[10px] text-[#8a7d66] tabular-nums mr-1.5">
          {msg.timestamp}
        </span>
        <span
          className={`text-[10px] font-semibold mr-1 ${
            isAdmin
              ? 'text-[#c4a052]'
              : isSystem
              ? 'text-[#8a7d66]'
              : 'text-[#c2b49a]'
          }`}
        >
          [{tagLabel}]
        </span>
        <span
          className={`font-semibold mr-1 ${
            isMe ? 'text-[#c4a052]' : isAdmin ? 'text-[#e8dec6]' : 'text-[#e8dec6]'
          }`}
        >
          {msg.username}:
        </span>
        <span
          className={
            isSystem
              ? 'text-[#8a7d66] italic'
              : isMe
              ? 'text-[#e8dec6]'
              : 'text-[#c2b49a]'
          }
        >
          {msg.text}
        </span>
      </div>
    </div>
  );
});
ChatMessageItem.displayName = 'ChatMessageItem';

export const ChatWidget = React.memo<ChatWidgetProps>(({
  messages,
  currentUser,
  nations,
  onSendMessage,
  onOpenAuth,
  isOpen,
  onClose
}) => {
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const wasOpenRef = useRef(false);

  const handleClose = useCallback(() => {
    audioEngine.playSfx('panelClose');
    onClose();
  }, [onClose]);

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

  // Track whether user is near the bottom of the message list
  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
  }, []);

  // Smart auto-scroll: instant on open, smooth on new message when near bottom
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      isNearBottomRef.current = true;
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
    } else if (isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputText.trim();
    if (!clean || isSending) return;

    if (!currentUser) {
      onOpenAuth();
      return;
    }

    try {
      setIsSending(true);
      setErrorMsg(null);
      const res = await onSendMessage(clean);
      if (res.success) {
        audioEngine.playSfx('click');
        setInputText('');
        isNearBottomRef.current = true;
      } else {
        audioEngine.playSfx('error');
        setErrorMsg(res.error || 'Fehler beim Übermitteln der Depesche.');
      }
    } catch {
      audioEngine.playSfx('error');
      setErrorMsg('Verbindungsfehler beim Übermitteln.');
    } finally {
      setIsSending(false);
    }
  };

  const playerNation = currentUser?.nationTag ? nations[currentUser.nationTag] : null;
  const currentUserId = currentUser?.id;

  if (!isOpen) return null;

  return (
    <aside
      aria-label="Diplomatenkammer"
      onWheel={(e) => e.stopPropagation()}
      className="fixed bottom-10 right-2 w-[320px] sm:w-[340px] h-[420px] max-h-[calc(100vh-6rem)] z-[45] px-panel rounded-[2px] bg-[#191512] border border-[#6e5932] shadow-2xl flex flex-col overflow-hidden select-none font-sans-ui"
    >
      {/* Header */}
      <div className="px-header px-3 py-2 flex items-center justify-between shrink-0 bg-[#14110f] border-b border-[#6e5932]">
        <div className="flex items-center gap-2 min-w-0">
          <Scroll size={14} className="text-[#c4a052] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="font-royal font-semibold text-[13px] text-[#e8dec6] leading-none truncate">
              Diplomatenkammer &amp; Kurier
            </h3>
            <span className="text-[10px] text-[#8a7d66] font-sans-ui mt-0.5 block leading-none truncate">
              Depeschen der europäischen Höfe
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleClose}
          className="px-btn p-1 rounded-[2px] text-[#8a7d66] hover:text-[#e8dec6] border border-transparent hover:border-[#6e5932] transition-colors shrink-0"
          title="Schließen"
          aria-label="Diplomatenkammer schließen"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Dispatch Lines Scroll Area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overscroll-contain bg-[#14110f] font-sans-ui"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-[#8a7d66] text-center px-4">
            <Scroll size={22} className="text-[#6e5932] mb-2" aria-hidden="true" />
            <p className="text-xs text-[#c2b49a]">Das Archiv der Depeschen ist leer.</p>
            <p className="text-[11px] text-[#8a7d66] mt-1">
              Verfasse die erste Botschaft an die Fürsten Europas.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <ChatMessageItem
              key={msg.id}
              msg={msg}
              isMe={Boolean(currentUserId && msg.userId === currentUserId)}
            />
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Error Message */}
      {errorMsg && (
        <div className="px-3 py-1.5 bg-[#2a1412] border-t border-[#c4544a]/70 text-[#e8c2be] text-[11px] flex justify-between items-center gap-2 shrink-0">
          <span className="truncate">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-[#c4544a] hover:text-[#e8c2be] shrink-0"
            aria-label="Fehlermeldung schließen"
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Footer: Input Form OR Locked Banner */}
      <div className="p-2 bg-[#0f0c0a] border-t border-[#6e5932] shrink-0">
        {currentUser ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                maxLength={500}
                placeholder={
                  currentUser.role === 'admin'
                    ? 'Kaiserliche Depesche verfassen'
                    : `Depesche als ${currentUser.username} (${playerNation?.name || 'Reich'})`
                }
                className="px-input flex-1 bg-[#14110f] border border-[#6e5932]/70 focus:border-[#c4a052] rounded-[2px] px-2 py-1 text-xs text-[#e8dec6] placeholder:text-[#8a7d66] outline-none font-sans-ui"
                disabled={isSending}
              />
              <button
                type="submit"
                disabled={!inputText.trim() || isSending}
                className="px-btn-primary px-2.5 py-1 rounded-[2px] bg-[#6e5932] hover:bg-[#c4a052] text-[#0f0c0a] disabled:opacity-40 transition-colors flex items-center justify-center shrink-0"
                title="Depesche absenden"
                aria-label="Depesche absenden"
              >
                <Send size={13} aria-hidden="true" />
              </button>
            </div>
            <div className="flex justify-between items-center px-0.5 text-[10px] text-[#8a7d66] font-sans-ui">
              <span className="truncate">
                Angemeldet: <span className="text-[#c2b49a] font-medium">{currentUser.username}</span>
              </span>
              <span className="tabular-nums shrink-0">{inputText.length}/500</span>
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[2px] bg-[#14110f] border border-[#6e5932]/60">
            <div className="flex items-center gap-1.5 text-[#c2b49a] text-[11px] font-sans-ui min-w-0">
              <Lock size={12} className="text-[#c4a052] shrink-0" aria-hidden="true" />
              <span className="truncate">Nur legitimierte Herrscher.</span>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-btn-primary px-2.5 py-1 rounded-[2px] bg-[#6e5932] hover:bg-[#c4a052] text-[#0f0c0a] text-[11px] font-sans-ui font-semibold shrink-0 transition-colors"
            >
              Anmelden
            </button>
          </div>
        )}
      </div>
    </aside>
  );
});
ChatWidget.displayName = 'ChatWidget';
