import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  resetKey?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorId: string | null;
  recovering: boolean;
}

const AUTO_RELOAD_KEY = 'nextia.errorBoundary.autoReloadAt';

function isChunkLoadError(error: Error) {
  return /dynamically imported module|loading chunk|module script failed|failed to fetch/i.test(error.message || '');
}

function shouldAutoReload(error: Error) {
  try {
    const last = Number(sessionStorage.getItem(AUTO_RELOAD_KEY) || 0);
    if (Date.now() - last < 60_000) return false;
    // Chunk failures after a deploy always recover with a fresh load; other
    // first errors get one automatic retry as well.
    return isChunkLoadError(error) || last === 0 || Date.now() - last >= 60_000;
  } catch {
    return isChunkLoadError(error);
  }
}

export class AppErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorId: null,
    recovering: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    const errorId = `err_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    return { hasError: true, error, errorId, recovering: shouldAutoReload(error) };
  }

  public componentDidUpdate(prevProps: Props) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, error: null, errorId: null, recovering: false });
    }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`[AppErrorBoundary:${this.state.errorId}]`, error, errorInfo);
    if (this.state.recovering) {
      try { sessionStorage.setItem(AUTO_RELOAD_KEY, String(Date.now())); } catch { /* ignore */ }
      window.setTimeout(() => window.location.reload(), 700);
    }
    // Optionally report to backend audit/log endpoint
    try {
      fetch('/api/logs/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          errorId: this.state.errorId,
          message: error.message,
          stack: error.stack,
          componentStack: errorInfo.componentStack,
          url: window.location.href,
        }),
      }).catch(() => {});
    } catch {
      // Ignore log fetch errors
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    window.location.href = '/';
  };

  public render() {
    if (this.state.hasError && this.state.recovering) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900 font-sans">
          <div className="flex flex-col items-center gap-4 text-center">
            <span className="h-10 w-10 animate-spin rounded-full border-4 border-blue-200 border-t-[#1677ff]" aria-hidden="true" />
            <p className="text-base font-bold text-slate-600">Recuperando a página…</p>
          </div>
        </div>
      );
    }
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900 font-sans">
          <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-slate-200 shadow-xl text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-600">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <div>
              <h2 className="text-2xl font-black tracking-tight text-slate-900">
                {this.props.fallbackTitle || 'Ops! Ocorreu um erro inesperado'}
              </h2>
              <p className="text-slate-500 text-sm mt-2 leading-relaxed">
                Desculpe o inconveniente. Uma falha de renderização foi capturada com segurança sem interromper o restante do sistema.
              </p>
              {this.state.errorId && (
                <div className="mt-4 p-3 bg-slate-100 rounded-xl text-xs font-mono text-slate-600 select-all border border-slate-200">
                  Código de erro: <strong>{this.state.errorId}</strong>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#5B4FE9] text-white font-bold text-sm hover:bg-[#4F46E5] transition shadow-md"
              >
                <RefreshCw className="w-4 h-4" /> Recarregar Página
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold text-sm hover:bg-slate-100 transition"
              >
                <Home className="w-4 h-4" /> Página Inicial
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
