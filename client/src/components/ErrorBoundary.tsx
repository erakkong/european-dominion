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
        className="fixed inset-0 z-[200] flex items-center justify-center bg-[#0f0c0a] p-4 select-none font-sans-ui"
      >
        <div className="w-full max-w-lg px-panel rounded-[2px] bg-[#191512] border border-[#6e5932] shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="px-header px-4 py-3 flex items-center gap-3 bg-[#14110f] border-b border-[#6e5932]">
            <div className="w-8 h-8 rounded-[2px] bg-[#2a1412] border border-[#c4544a]/70 flex items-center justify-center shrink-0">
              <ShieldAlert size={16} className="text-[#c4544a]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-sans-ui text-[10px] uppercase tracking-[0.14em] text-[#8a7d66]">
                Kaiserliche Reichskanzlei
              </p>
              <h1 className="font-royal text-[15px] font-semibold text-[#e8dec6] leading-snug">
                {title}
              </h1>
            </div>
          </div>

          {/* Body */}
          <div className="px-4 py-4 space-y-4 bg-[#191512]">
            <p className="font-sans-ui text-xs text-[#c2b49a] leading-relaxed">
              Die Darstellung musste aus Sicherheitsgründen unterbrochen werden. Bitte lade die
              Seite neu, um das Spiel in einem stabilen Zustand fortzusetzen.
            </p>

            {/* Collapsible error details */}
            {error && (
              <div className="rounded-[2px] bg-[#14110f] border border-[#6e5932]/50 overflow-hidden">
                <button
                  type="button"
                  onClick={this.toggleDetails}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-sans-ui text-[#e8dec6] hover:bg-[#1e1914] transition-colors cursor-pointer"
                  aria-expanded={showDetails}
                >
                  <span className="font-medium">
                    {showDetails ? 'Fehlerdetails ausblenden' : 'Fehlerdetails anzeigen'}
                  </span>
                  {showDetails ? (
                    <ChevronUp size={14} className="text-[#c4a052] shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown size={14} className="text-[#c4a052] shrink-0" aria-hidden="true" />
                  )}
                </button>

                {showDetails && (
                  <div className="border-t border-[#6e5932]/40 px-3 py-2.5 bg-[#0f0c0a] max-h-40 overflow-auto select-text">
                    <p className="font-mono text-[11px] text-[#c4544a] break-words">
                      {error.name}: {error.message}
                    </p>
                    {errorInfo?.componentStack && (
                      <pre className="mt-2 font-mono text-[10px] leading-relaxed text-[#8a7d66] whitespace-pre-wrap break-words">
                        {errorInfo.componentStack.trim()}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-[#6e5932]/40 pt-3 flex justify-end">
              <button
                type="button"
                onClick={this.handleReload}
                className="px-btn-primary px-4 py-1.5 rounded-[2px] bg-[#6e5932] hover:bg-[#c4a052] text-[#0f0c0a] font-sans-ui font-semibold text-xs inline-flex items-center gap-2 transition-colors"
              >
                <RotateCw size={13} aria-hidden="true" />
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
