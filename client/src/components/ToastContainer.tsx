import React from 'react';
import { Info, CheckCircle2, AlertTriangle, XCircle, X, type LucideIcon } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message?: string;
}

export interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const TOAST_STYLES: Record<
  ToastMessage['type'],
  {
    border: string;
    accentBar: string;
    iconBg: string;
    iconColor: string;
    titleColor: string;
    Icon: LucideIcon;
  }
> = {
  info: {
    border: 'border-[#d4af37]/45',
    accentBar: 'bg-gradient-to-b from-[#f3d576] to-[#9a7b2c]',
    iconBg: 'bg-[#1c263c] border-[#d4af37]/40',
    iconColor: 'text-amber-300',
    titleColor: 'text-amber-100',
    Icon: Info,
  },
  success: {
    border: 'border-emerald-500/45',
    accentBar: 'bg-gradient-to-b from-emerald-300 to-emerald-600',
    iconBg: 'bg-emerald-950/70 border-emerald-500/40',
    iconColor: 'text-emerald-300',
    titleColor: 'text-emerald-100',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-amber-500/55',
    accentBar: 'bg-gradient-to-b from-amber-300 to-orange-600',
    iconBg: 'bg-amber-950/70 border-amber-500/45',
    iconColor: 'text-amber-300',
    titleColor: 'text-amber-100',
    Icon: AlertTriangle,
  },
  error: {
    border: 'border-rose-500/55',
    accentBar: 'bg-gradient-to-b from-rose-400 to-[#7a141b]',
    iconBg: 'bg-rose-950/80 border-rose-500/45',
    iconColor: 'text-rose-300',
    titleColor: 'text-rose-100',
    Icon: XCircle,
  },
};

const KEYFRAMES_CSS = `
@keyframes paxToastEnter {
  from {
    opacity: 0;
    transform: translate3d(20px, 8px, 0) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
}
.pax-toast-enter {
  animation: paxToastEnter 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
  will-change: transform, opacity;
}
@media (prefers-reduced-motion: reduce) {
  .pax-toast-enter {
    animation: none;
  }
}
`;

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <>
      <style>{KEYFRAMES_CSS}</style>
      <div
        role="region"
        aria-label="Benachrichtigungen"
        className="fixed bottom-14 right-4 z-[120] flex flex-col-reverse gap-2 w-[min(21rem,calc(100vw-2rem))] pointer-events-none select-none"
      >
        {toasts.map((toast) => {
          const style = TOAST_STYLES[toast.type];
          const IconComponent = style.Icon;

          return (
            <div
              key={toast.id}
              role={toast.type === 'error' ? 'alert' : 'status'}
              className={`pax-toast-enter pointer-events-auto relative flex items-start gap-2.5 overflow-hidden rounded border ${style.border} bg-[#0e1422]/95 px-3 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(243,213,118,0.12)] backdrop-blur-md`}
            >
              {/* Left accent stripe */}
              <div
                className={`absolute left-0 top-0 bottom-0 w-[3px] ${style.accentBar}`}
                aria-hidden="true"
              />

              {/* Subtle corner filigree */}
              <div
                className="absolute top-0.5 right-0.5 w-1.5 h-1.5 border-t border-r border-amber-300/25 pointer-events-none"
                aria-hidden="true"
              />

              {/* Status Icon */}
              <div
                className={`mt-0.5 ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border ${style.iconBg}`}
              >
                <IconComponent size={13} className={style.iconColor} aria-hidden={true} />
              </div>

              {/* Content */}
              <div className="min-w-0 flex-1 pr-1">
                <p className={`font-royal text-xs font-bold leading-snug tracking-wide ${style.titleColor}`}>
                  {toast.title}
                </p>
                {toast.message && (
                  <p className="mt-0.5 font-sans-ui text-[11px] leading-snug text-slate-300/90 break-words">
                    {toast.message}
                  </p>
                )}
              </div>

              {/* Dismiss button */}
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Meldung schließen"
                className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-amber-200 transition-colors cursor-pointer"
              >
                <X size={13} aria-hidden={true} />
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
};

export default ToastContainer;
