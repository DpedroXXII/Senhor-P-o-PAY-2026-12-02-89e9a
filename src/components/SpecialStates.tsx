import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  Compass,
  Croissant,
  HelpCircle,
  Home,
  Inbox,
  Lock,
  LogIn,
  MapPin,
  MessageCircle,
  RefreshCw,
  ShieldAlert,
  Ticket,
  WifiOff,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { Member, StoreInfo } from '../domain/types';
import { BakeryPageBackground, BarcodeSVG, SENHOR_PAO_LOGO_URL } from './BrandAssets';

function BakeryBrandBanner() {
  return (
    <div className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] px-6 py-4 flex items-center justify-center border-b-[3px] border-[#FFD100]">
      <img
        src={SENHOR_PAO_LOGO_URL}
        alt="Senhor Pão — Panificadora e Confeitaria"
        className="h-14 w-auto object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.24)]"
      />
    </div>
  );
}

export function OfflineBanner({
  onRetry,
  onOpenOfflinePage,
}: {
  onRetry?: () => void;
  onOpenOfflinePage?: () => void;
}) {
  return (
    <div
      role="status"
      className="bg-[#4E160F] text-white px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium border-b border-[#FFD100]/40"
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-4 h-4 text-[#FFD100] shrink-0" />
        <span className="truncate">
          Sem conexão. Exibindo seu último saldo e cartão salvos no aparelho.
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {onOpenOfflinePage && (
          <button
            type="button"
            onClick={onOpenOfflinePage}
            className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold transition cursor-pointer"
          >
            Detalhes
          </button>
        )}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1 rounded-full bg-[#EC0908] hover:bg-[#B50404] text-white text-[11px] font-semibold transition cursor-pointer"
          >
            Reconectar
          </button>
        )}
      </div>
    </div>
  );
}

export function OfflineFullScreen({
  lastPoints,
  member,
  store,
  onRetry,
  onContinueOffline,
}: {
  lastPoints?: number;
  member?: Member | null;
  store?: StoreInfo;
  onRetry: () => boolean | void;
  onContinueOffline?: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);

  const pdvShortCode = member
    ? member.codigoCartao.replace(/\D/g, '').slice(-4) || '8421'
    : null;

  const handleRetryClick = () => {
    setChecking(true);
    setRetryFeedback(null);
    window.setTimeout(() => {
      const reconnected = onRetry();
      setChecking(false);
      if (reconnected === false) {
        setRetryFeedback(
          'Ainda sem sinal de internet. Verifique seu Wi-Fi ou dados móveis e tente novamente.'
        );
      }
    }, 350);
  };

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col items-center justify-center px-4 py-8">
      <BakeryPageBackground />
      <div className="relative z-10 w-full max-w-md space-y-4">
        <div className="bg-[#FFFBF5]/96 backdrop-blur-xs rounded-[28px] border border-[#ECCD99] shadow-[0_16px_38px_rgba(181,4,4,0.12)] overflow-hidden">
          <BakeryBrandBanner />

          <div className="p-6 sm:p-7 text-center flex flex-col items-center gap-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF2E2] border border-[#ECCD99] text-[#B50404] text-[11px] font-bold">
              <WifiOff className="w-3.5 h-3.5 text-[#D80607]" />
              Modo Offline
            </span>

            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-extrabold text-[#7A0404] tracking-tight">
                Você está sem internet
              </h1>
              <p className="text-xs sm:text-[13px] text-[#5A2918] leading-relaxed max-w-sm">
                Não se preocupe — seu cartão de balcão e seu último saldo continuam
                salvos neste aparelho para você usar na padaria.
              </p>
            </div>

            {member && (
              <div className="w-full rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] p-4 space-y-3 text-left">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#7A4F38] block">
                      Último Saldo Salvo
                    </span>
                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <span className="font-display text-2xl font-extrabold text-[#D80607] tabular-nums">
                        {typeof lastPoints === 'number'
                          ? lastPoints.toLocaleString('pt-BR')
                          : '0'}
                      </span>
                      <span className="font-display text-xs font-bold text-[#3F120C]">
                        Pontos Pão
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#7A4F38] block">
                      Código PDV
                    </span>
                    <span className="font-display text-lg font-bold text-[#3F120C] tabular-nums">
                      {pdvShortCode}
                    </span>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-[#ECCD99] px-4 py-3 flex flex-col items-center">
                  <BarcodeSVG
                    value={member.codigoCartao}
                    height={62}
                    fgColor="#000000"
                    bgColor="#FFFFFF"
                    className="w-full max-w-[240px]"
                  />
                  <span className="text-[11px] font-medium text-[#7A4F38] mt-1">
                    Titular: {member.nome}
                  </span>
                </div>
              </div>
            )}

            <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              <div className="rounded-2xl bg-[#F4FBF7] border border-[#CBEEDB] p-3.5 space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  Disponível offline
                </span>
                <ul className="text-[11px] text-emerald-900/80 space-y-1 leading-snug">
                  <li>• Consultar último saldo salvo</li>
                  <li>• Mostrar código no balcão</li>
                  <li>• Ver endereço e horários</li>
                </ul>
              </div>

              <div className="rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] p-3.5 space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#9E0303]">
                  <XCircle className="w-3.5 h-3.5 text-[#D80607] shrink-0" />
                  Requer internet
                </span>
                <ul className="text-[11px] text-[#5A2918] space-y-1 leading-snug">
                  <li>• Gerar novos cupons</li>
                  <li>• Atualizar compras recentes</li>
                  <li>• Alterar senha e cadastro</li>
                </ul>
              </div>
            </div>

            {retryFeedback && (
              <p
                role="alert"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-[11.5px] font-medium text-[#9E0303]"
              >
                {retryFeedback}
              </p>
            )}

            <div className="w-full flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={handleRetryClick}
                disabled={checking}
                className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_10px_22px_rgba(216,6,7,0.26)] transition cursor-pointer disabled:opacity-70"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Verificando conexão...' : 'Tentar reconectar'}
              </button>

              {onContinueOffline && (
                <button
                  type="button"
                  onClick={onContinueOffline}
                  className="w-full h-11 rounded-full bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[#4E160F] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Voltar ao Início (modo offline)
                </button>
              )}
            </div>
          </div>
        </div>

        {store && (
          <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] px-4 py-3 text-[11px] text-[#5A2918] flex flex-col gap-1">
            <div className="flex items-center gap-2 font-bold text-[#3F120C]">
              <MapPin className="w-3.5 h-3.5 text-[#D80607] shrink-0" />
              <span className="truncate">{store.endereco}</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-[#D80607] shrink-0" />
              <span>{store.horario}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ErrorStateCard({
  message = 'Não foi possível carregar suas informações agora.',
  onRetry,
}: {
  message?: string;
  onRetry: () => void;
}) {
  return (
    <div className="bg-[#FFFBF5] rounded-[26px] border border-[#ECCD99] p-6 text-center flex flex-col items-center gap-3 shadow-xs">
      <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <h2 className="font-display text-lg font-bold text-[#3F120C]">
        Algo deu errado
      </h2>
      <p className="text-xs sm:text-sm text-[#5A2918] max-w-xs leading-relaxed">
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-1 inline-flex items-center gap-2 px-5 h-11 rounded-full bg-gradient-to-b from-[#EC0908] to-[#B50404] border border-[#B50404] hover:brightness-105 text-white text-xs font-bold transition cursor-pointer shadow-xs"
      >
        <RefreshCw className="w-4 h-4" />
        Tentar de novo
      </button>
    </div>
  );
}

export function LoadingSkeletonView() {
  return (
    <div className="space-y-4 animate-pulse" aria-label="Carregando dados">
      <div className="h-44 rounded-[26px] bg-[#F7E4CA] border border-[#ECCD99]" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-24 rounded-2xl bg-[#FDF5EA] border border-[#ECCD99]" />
        <div className="h-24 rounded-2xl bg-[#FDF5EA] border border-[#ECCD99]" />
      </div>
      <div className="h-52 rounded-[26px] bg-[#FDF5EA] border border-[#ECCD99]" />
    </div>
  );
}

export function EmptyStateCard({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-[#FDF5EA]/95 rounded-[26px] border border-[#ECCD99] p-7 text-center flex flex-col items-center gap-2.5">
      <div className="w-11 h-11 rounded-2xl bg-[#FFF4CC] border border-[#EBC04D] text-[#D80607] flex items-center justify-center">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="font-display text-base font-bold text-[#3F120C]">{title}</h3>
      <p className="text-xs sm:text-sm text-[#5A2918] max-w-xs leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-2 px-5 h-10 rounded-full bg-gradient-to-b from-[#EC0908] to-[#B50404] border border-[#B50404] hover:brightness-105 text-white text-xs font-bold cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function MaintenanceScreen({
  store,
  onExit,
}: {
  store?: StoreInfo;
  onExit?: () => void;
}) {
  const cleanPhone = store?.telefone.replace(/\D/g, '') || '';
  return (
    <div className="relative z-10 min-h-screen bg-transparent flex items-center justify-center p-5">
      <BakeryPageBackground />
      <div className="relative z-10 w-full max-w-md bg-[#FFFBF5]/96 backdrop-blur-xs rounded-[28px] border border-[#ECCD99] shadow-[0_16px_38px_rgba(181,4,4,0.12)] overflow-hidden">
        <BakeryBrandBanner />

        <div className="p-7 sm:p-8 text-center flex flex-col items-center gap-4">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF4CC] border border-[#EBC04D] text-[#8C5800] text-[11px] font-bold">
            <Wrench className="w-3.5 h-3.5" />
            Manutenção Programada • 503
          </span>

          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-extrabold text-[#7A0404] tracking-tight">
              Estamos preparando melhorias
            </h1>
            <p className="text-xs sm:text-[13px] text-[#5A2918] leading-relaxed">
              O Clube da Padaria Senhor Pão está passando por uma manutenção rápida.
              Seus Pontos Pão e cupons continuam 100% seguros e voltaremos em instantes.
            </p>
          </div>

          {store && (
            <div className="w-full rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] p-3.5 text-left text-xs text-[#5A2918] space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-[#3F120C]">
                <Clock className="w-3.5 h-3.5 text-[#D80607] shrink-0" />
                <span>{store.horario}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#D80607] shrink-0" />
                <span>{store.endereco}</span>
              </div>
            </div>
          )}

          <div className="w-full flex flex-col gap-2 pt-1">
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(216,6,7,0.26)] transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Verificar novamente
              </button>
            )}
            {cleanPhone && (
              <a
                href={`https://wa.me/55${cleanPhone}`}
                target="_blank"
                rel="noreferrer"
                className="w-full h-11 rounded-full bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[#4E160F] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
              >
                <MessageCircle className="w-4 h-4 text-[#D80607]" />
                Falar com a Padaria no WhatsApp
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ForceUpdateScreen({ onExit }: { onExit?: () => void }) {
  return (
    <div className="relative z-10 min-h-screen bg-transparent flex items-center justify-center p-5">
      <BakeryPageBackground />
      <div className="relative z-10 w-full max-w-md bg-[#FFFBF5]/96 backdrop-blur-xs rounded-[28px] border border-[#ECCD99] shadow-[0_16px_38px_rgba(181,4,4,0.12)] overflow-hidden">
        <BakeryBrandBanner />

        <div className="p-7 sm:p-8 text-center flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center">
            <ArrowUpCircle className="w-7 h-7" />
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF2E2] border border-[#ECCD99] text-[#B50404] text-[11px] font-bold">
            Atualização Obrigatória
          </span>

          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-extrabold text-[#7A0404] tracking-tight">
              Nova versão disponível
            </h1>
            <p className="text-xs sm:text-[13px] text-[#5A2918] leading-relaxed">
              Atualize o aplicativo Senhor Pão para continuar acumulando e resgatando
              seus Pontos Pão com todas as novidades e segurança.
            </p>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="mt-1 w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(216,6,7,0.26)] transition cursor-pointer"
          >
            <ArrowUpCircle className="w-4 h-4" />
            Atualizar agora
          </button>
        </div>
      </div>
    </div>
  );
}

export function SessionExpiredScreen({ onRelogin }: { onRelogin: () => void }) {
  return (
    <div className="relative z-10 min-h-screen bg-transparent flex items-center justify-center p-5">
      <BakeryPageBackground />
      <div className="relative z-10 w-full max-w-md bg-[#FFFBF5]/96 backdrop-blur-xs rounded-[28px] border border-[#ECCD99] shadow-[0_16px_38px_rgba(181,4,4,0.12)] overflow-hidden">
        <BakeryBrandBanner />

        <div className="p-7 sm:p-8 text-center flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center">
            <LogIn className="w-6 h-6" />
          </div>

          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-extrabold text-[#7A0404] tracking-tight">
              Sua sessão expirou
            </h1>
            <p className="text-xs sm:text-[13px] text-[#5A2918] leading-relaxed">
              Por segurança, confirme seu acesso novamente para continuar usando seus
              pontos e cupons na Padaria Senhor Pão.
            </p>
          </div>

          <button
            type="button"
            onClick={onRelogin}
            className="mt-1 w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(216,6,7,0.26)] transition cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Entrar novamente
          </button>
        </div>
      </div>
    </div>
  );
}

export function ForbiddenScreen({
  requiredRoleLabel = 'Equipe autorizada',
  onBack,
  onAuthenticate,
}: {
  requiredRoleLabel?: string;
  onBack: () => void;
  onAuthenticate?: () => void;
}) {
  return (
    <div className="relative z-10 min-h-screen bg-transparent flex items-center justify-center p-5">
      <BakeryPageBackground />
      <div className="relative z-10 w-full max-w-md bg-[#FFFBF5]/96 backdrop-blur-xs rounded-[28px] border border-[#ECCD99] shadow-[0_16px_38px_rgba(181,4,4,0.12)] overflow-hidden">
        <BakeryBrandBanner />

        <div className="p-7 sm:p-8 text-center flex flex-col items-center gap-4">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[11px] font-bold">
            <Lock className="w-3.5 h-3.5" />
            Acesso Restrito • 403
          </span>

          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-extrabold text-[#7A0404] tracking-tight">
              Sem permissão de acesso
            </h1>
            <p className="text-xs sm:text-[13px] text-[#5A2918] leading-relaxed">
              Esta área é exclusiva para o perfil{' '}
              <strong className="text-[#3F120C]">{requiredRoleLabel}</strong> da
              Padaria Senhor Pão.
            </p>
          </div>

          <div className="w-full flex flex-col gap-2 pt-1">
            {onAuthenticate && (
              <button
                type="button"
                onClick={onAuthenticate}
                className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-sm font-bold shadow-[0_8px_20px_rgba(216,6,7,0.26)] transition cursor-pointer"
              >
                Entrar com conta da equipe
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              className="w-full h-11 rounded-full bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[#4E160F] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              Voltar ao Início
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function NotFoundScreen({
  attemptedPath,
  onGoHome,
  onOpenCoupons,
  onOpenHelp,
  onOpenLocation,
}: {
  attemptedPath?: string;
  onGoHome: () => void;
  onOpenCoupons?: () => void;
  onOpenHelp?: () => void;
  onOpenLocation?: () => void;
}) {
  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex items-center justify-center p-5">
      <BakeryPageBackground />
      <div className="relative z-10 w-full max-w-md bg-[#FFFBF5]/96 backdrop-blur-xs rounded-[28px] border border-[#ECCD99] shadow-[0_16px_38px_rgba(181,4,4,0.12)] overflow-hidden">
        <BakeryBrandBanner />

        <div className="p-7 sm:p-8 text-center flex flex-col items-center gap-4">
          <div className="relative flex flex-col items-center">
            <div className="px-5 py-2.5 rounded-3xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center gap-3 shadow-2xs">
              <div className="w-10 h-10 rounded-2xl bg-white border border-[#ECCD99] text-[#D80607] flex items-center justify-center">
                <Croissant className="w-5 h-5" />
              </div>
              <span className="font-display text-4xl font-extrabold tracking-[-0.04em] text-[#D80607] tabular-nums leading-none">
                404
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-extrabold text-[#7A0404] tracking-tight">
              Página não encontrada
            </h1>
            <p className="text-xs sm:text-[13px] text-[#5A2918] leading-relaxed max-w-xs mx-auto">
              O endereço que você tentou abrir não existe, foi movido ou não faz mais
              parte do aplicativo.
            </p>
            {attemptedPath && attemptedPath !== '/404' && attemptedPath !== '/nao-encontrada' && (
              <div className="pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-[11px] font-mono text-[#7A4F38] max-w-full truncate">
                  <Compass className="w-3.5 h-3.5 text-[#D80607] shrink-0" />
                  {attemptedPath}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onGoHome}
            className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(216,6,7,0.26)] transition cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Voltar ao Início
          </button>

          {(onOpenCoupons || onOpenHelp || onOpenLocation) && (
            <div className="w-full pt-2 border-t border-[#ECCD99] space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#7A4F38] block">
                Atalhos úteis
              </span>
              <div className="grid grid-cols-3 gap-2">
                {onOpenCoupons && (
                  <button
                    type="button"
                    onClick={onOpenCoupons}
                    className="py-2.5 px-2 rounded-xl bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[11px] font-bold text-[#3F120C] flex flex-col items-center gap-1 transition cursor-pointer"
                  >
                    <Ticket className="w-4 h-4 text-[#D80607]" />
                    Cupons
                  </button>
                )}
                {onOpenLocation && (
                  <button
                    type="button"
                    onClick={onOpenLocation}
                    className="py-2.5 px-2 rounded-xl bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[11px] font-bold text-[#3F120C] flex flex-col items-center gap-1 transition cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-[#D80607]" />
                    Padaria
                  </button>
                )}
                {onOpenHelp && (
                  <button
                    type="button"
                    onClick={onOpenHelp}
                    className="py-2.5 px-2 rounded-xl bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[11px] font-bold text-[#3F120C] flex flex-col items-center gap-1 transition cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4 text-[#D80607]" />
                    Ajuda
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage:
        error instanceof Error ? error.message : 'Erro inesperado na interface.',
    };
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  handleReloadHome = () => {
    try {
      window.history.replaceState(null, '', '/');
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="relative z-10 min-h-screen bg-transparent flex items-center justify-center p-5">
          <BakeryPageBackground />
          <div className="relative z-10 w-full max-w-md bg-[#FFFBF5]/96 backdrop-blur-xs rounded-[28px] border border-[#FECACA] shadow-[0_16px_38px_rgba(216,6,7,0.14)] overflow-hidden">
            <BakeryBrandBanner />

            <div className="p-7 sm:p-8 text-center flex flex-col items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[11px] font-bold">
                Erro Inesperado • 500
              </span>
              <div className="space-y-1.5">
                <h1 className="font-display text-xl font-extrabold text-[#7A0404]">
                  Ocorreu um erro inesperado
                </h1>
                <p className="text-xs text-[#5A2918] leading-relaxed">
                  {this.state.errorMessage ||
                    'Não foi possível exibir esta tela no momento. Seus pontos continuam seguros.'}
                </p>
              </div>
              <div className="w-full flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] to-[#B50404] border border-[#B50404] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Tentar novamente
                </button>
                <button
                  type="button"
                  onClick={this.handleReloadHome}
                  className="w-full h-11 rounded-full bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[#4E160F] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Home className="w-3.5 h-3.5" />
                  Recarregar do Início
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
