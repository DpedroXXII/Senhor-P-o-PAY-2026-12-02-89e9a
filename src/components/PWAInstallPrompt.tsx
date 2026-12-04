import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] text-[#D80607] text-xs font-bold transition-colors whitespace-nowrap active:scale-[0.98] cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 stroke-[2.3]" />
        <span>Instalar app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] text-[#3F120C] text-xs font-bold transition-colors whitespace-nowrap active:scale-[0.98] cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#D80607]" />
          <span>Instalar</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Instalar Senhor Pão Recompensas no iPhone"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#3F120C]/60 backdrop-blur-sm p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div className="animate-modal-pop w-full max-w-sm rounded-[28px] bg-[#FFFBF5] border border-[#ECCD99] overflow-hidden shadow-2xl">
              <div className="bg-gradient-to-r from-[#EC0908] via-[#CD0506] to-[#9E0303] px-5 py-3.5 border-b-2 border-[#FFD100] flex items-center justify-between text-white">
                <h3 className="font-display text-base font-extrabold tracking-tight">
                  Instalar na tela inicial
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar"
                  className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center text-white hover:bg-white/25 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6">
                <p className="text-sm font-medium text-[#5A2918] leading-relaxed">
                  1. Toque no botão <strong className="text-[#3F120C]">Compartilhar</strong> na barra do Safari.
                  <br />
                  2. Role para baixo e toque em{' '}
                  <strong className="text-[#3F120C]">Adicionar à Tela de Início</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-5 w-full h-11 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-sm font-bold transition-all cursor-pointer"
                >
                  Entendi
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-5 left-4 z-50 flex items-center gap-2 rounded-full bg-[#3F120C] border border-[#7A4F38] px-4 py-2.5 text-xs font-bold text-white shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-[#FFD100] shrink-0" />
      <span>Modo offline — exibindo seus dados salvos</span>
    </div>
  );
}
