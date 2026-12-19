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
    iconColor: string;
    titleColor: string;
    Icon: LucideIcon;
  }
> = {
  info: {
    border: 'border-[#6e5932]',
    accentBar: 'bg-[#c4a052]',
    iconColor: 'text-[#c4a052]',
    titleColor: 'text-[#e8dec6]',
    Icon: Info,
  },
  success: {
    border: 'border-[#6ea36a]/70',
    accentBar: 'bg-[#6ea36a]',
    iconColor: 'text-[#6ea36a]',
    titleColor: 'text-[#e8dec6]',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-[#c4a052]/80',
    accentBar: 'bg-[#c4a052]',
    iconColor: 'text-[#c4a052]',
    titleColor: 'text-[#e8dec6]',
    Icon: AlertTriangle,
  },
  error: {
    border: 'border-[#c4544a]/80',
    accentBar: 'bg-[#c4544a]',
    iconColor: 'text-[#c4544a]',
    titleColor: 'text-[#e8dec6]',
    Icon: XCircle,
  },
};

const KEYFRAMES_CSS = `
@keyframes pxToastEnter {
  from {
    opacity: 0;
    transform: translate3d(16px, 0, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}
.px-toast-enter {
  animation: pxToastEnter 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
  will-change: transform, opacity;
}
@media (prefers-reduced-motion: reduce) {
  .px-toast-enter {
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
        className="fixed bottom-11 right-3 z-[120] flex flex-col-reverse gap-1.5 w-[min(20rem,calc(100vw-1.5rem))] pointer-events-none select-none font-sans-ui"
      >
        {toasts.map((toast) => {
          const style = TOAST_STYLES[toast.type];
          const IconComponent = style.Icon;

          return (
            <div
              key={toast.id}
              role={toast.type === 'error' ? 'alert' : 'status'}
              className={`px-toast-enter pointer-events-auto relative flex items-start gap-2.5 overflow-hidden rounded-[2px] border ${style.border} bg-[#191512] pl-3 pr-2 py-2 shadow-xl`}
            >
              {/* Left accent stripe */}
              <div
                className={`absolute left-0 top-0 bottom-0 w-[2px] ${style.accentBar}`}
                aria-hidden="true"
              />

              {/* Status Icon */}
              <IconComponent size={14} className={`mt-0.5 shrink-0 ${style.iconColor}`} aria-hidden={true} />

              {/* Content */}
              <div className="min-w-0 flex-1">
                <p className={`font-sans-ui text-xs font-semibold leading-snug ${style.titleColor}`}>
                  {toast.title}
                </p>
                {toast.message && (
                  <p className="mt-0.5 font-sans-ui text-[11px] leading-snug text-[#c2b49a] break-words">
                    {toast.message}
                  </p>
                )}
              </div>

              {/* Dismiss button */}
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Meldung schließen"
                className="shrink-0 rounded-[2px] p-0.5 text-[#8a7d66] hover:text-[#e8dec6] transition-colors cursor-pointer"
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
