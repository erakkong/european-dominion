import React, { Component, ErrorInfo, ReactNode } from 'react';
import { ShieldAlert, RotateCw, ChevronDown, ChevronUp } from 'lucide-react';

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    errorInfo: null,
    showDetails: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    console.error('[ErrorBoundary] Unbehandelter Render-Fehler:', error, errorInfo);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private toggleDetails = (): void => {
    this.setState((prev) => ({ showDetails: !prev.showDetails }));
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { error, errorInfo, showDetails } = this.state;
    const title = this.props.fallbackTitle ?? 'Ein unerwarteter Fehler ist aufgetreten';

    return (
      <div
        role="alert"
        className="fixed inset-0 z-[200] flex items-center justify-center bg-[#06090f] p-4 select-none"
        style={{
          backgroundImage:
            'radial-gradient(circle at center, rgba(22, 30, 48, 0.6) 0%, rgba(6, 9, 15, 1) 70%)',
        }}
      >
        <div className="relative w-full max-w-lg imperial-panel rounded-md overflow-hidden">
          {/* Ornate gold corner accents */}
          <div className="absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t border-l border-[#d4af37]/60 pointer-events-none" />
          <div className="absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t border-r border-[#d4af37]/60 pointer-events-none" />
          <div className="absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b border-l border-[#d4af37]/60 pointer-events-none" />
          <div className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b border-r border-[#d4af37]/60 pointer-events-none" />

          {/* Header */}
          <div className="imperial-header px-5 py-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#a8252d] to-[#5a1015] border border-[#d4af37] shadow-lg flex items-center justify-center shrink-0">
              <ShieldAlert size={20} className="text-amber-200" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-royal text-[10px] uppercase tracking-[0.2em] text-amber-400/80">
                Kaiserliche Reichskanzlei
              </p>
              <h1 className="font-royal text-base sm:text-lg font-bold text-amber-100 leading-snug text-gold-glow">
                {title}
              </h1>
            </div>
          </div>

          {/* Body */}
          <div className="px-5 py-5 space-y-4">
            <p className="font-parchment text-sm sm:text-base text-slate-200/90 leading-relaxed">
              Die Darstellung musste aus Sicherheitsgründen unterbrochen werden. Bitte lade die
              Seite neu, um das Spiel in einem stabilen Zustand fortzusetzen.
            </p>

            {/* Collapsible error details */}
            {error && (
              <div className="imperial-recessed-slot rounded overflow-hidden">
                <button
                  type="button"
                  onClick={this.toggleDetails}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-sans-ui text-amber-200/90 hover:text-amber-100 transition-colors cursor-pointer"
                  aria-expanded={showDetails}
                >
                  <span className="font-medium">
                    {showDetails ? 'Fehlerdetails ausblenden' : 'Fehlerdetails anzeigen'}
                  </span>
                  {showDetails ? (
                    <ChevronUp size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
                  )}
                </button>

                {showDetails && (
                  <div className="border-t border-[#9a7b2c]/30 px-3 py-2.5 bg-[#060a12]/90 max-h-40 overflow-auto select-text">
                    <p className="font-mono text-[11px] text-rose-300 break-words">
                      {error.name}: {error.message}
                    </p>
                    {errorInfo?.componentStack && (
                      <pre className="mt-2 font-mono text-[10px] leading-relaxed text-slate-400 whitespace-pre-wrap break-words">
                        {errorInfo.componentStack.trim()}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="regal-divider" />

            {/* Actions */}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={this.handleReload}
                className="imperial-btn-gold px-4 py-2 rounded text-xs sm:text-sm inline-flex items-center gap-2"
              >
                <RotateCw size={14} aria-hidden="true" />
                <span>Neu laden</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
