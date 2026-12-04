import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { isNativeApp } from './utils/androidBridge';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro inesperado na interface:', error, info);
  }

  handleRecover = () => {
    try {
      window.localStorage.removeItem('sp_db_v3');
    } catch {
      // ignore storage access issues
    }
    if (typeof caches !== 'undefined') {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .finally(() => window.location.reload());
      return;
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen sp-page-bg text-[#3F120C] flex items-center justify-center p-6">
          <div className="w-full max-w-sm bg-[#FFFBF5]/96 backdrop-blur-xs rounded-[24px] border border-[#ECCD99] shadow-[0_12px_30px_rgba(181,4,4,0.10)] p-6 text-center flex flex-col items-center gap-3">
            <img
              src="/assets/aistudio/Logo_de_Padaria_Senhor_P_o_a5f44cd4.png"
              alt="Senhor Pão — Panificadora e Confeitaria"
              className="h-16 w-auto object-contain"
            />
            <h1 className="font-display text-xl font-extrabold text-[#7A0404]">
              Ops! Algo saiu do esperado
            </h1>
            <p className="text-sm font-medium text-[#5A2918]">
              Toque abaixo para recarregar o aplicativo Senhor Pão.
            </p>
            <button
              type="button"
              onClick={this.handleRecover}
              className="mt-2 w-full h-11 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-sm font-bold shadow-[0_8px_18px_rgba(216,6,7,0.26)] transition-all cursor-pointer"
            >
              Recarregar aplicativo
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);

if ('serviceWorker' in navigator && !isNativeApp()) {
  if (import.meta.env.DEV) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  } else if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Ignore service worker registration errors in restricted previews
      });
    });
  }
}
