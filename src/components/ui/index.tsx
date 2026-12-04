import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Inbox,
  RefreshCw,
  X,
} from 'lucide-react';

/**
 * Cabeçalho de página em tela cheia nas cores oficiais da Logo Senhor Pão.
 */
export function PageHeader({
  title,
  subtitle,
  onBack,
  rightAction,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  rightAction?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-30 bg-gradient-to-r from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white pt-safe shadow-[0_8px_24px_rgba(181,4,4,0.22)]">
      <div className="max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Voltar"
            className="w-11 h-11 rounded-full bg-[#FFF9F0] hover:bg-white text-[#B50404] flex items-center justify-center shrink-0 shadow-sm border border-[#FFD100]/60 transition-transform active:scale-95 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-lg font-extrabold text-white truncate tracking-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-[11px] font-medium text-[#FFF4CC] truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {rightAction && <div className="shrink-0">{rightAction}</div>}
      </div>
      {/* Filete dourado assinatura Senhor Pão */}
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-gradient-to-r from-[#FFD100] via-[#FFE66D] to-[#FFD100]"
      />
    </header>
  );
}

/**
 * Cartão padrão creme pergaminho da Padaria Senhor Pão.
 */
export function UiCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`bg-[#FDF5EA]/95 rounded-[24px] border border-[#ECCD99] p-5 shadow-[0_8px_22px_rgba(181,4,4,0.06)] ${className}`}
    >
      {children}
    </section>
  );
}

/**
 * Botão reutilizável nas cores oficiais da Logo Senhor Pão.
 */
export function UiButton({
  children,
  onClick,
  type = 'button',
  variant = 'primary',
  disabled = false,
  fullWidth = false,
  className = '',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  variant?: 'primary' | 'secondary' | 'dark' | 'danger' | 'ghost';
  disabled?: boolean;
  fullWidth?: boolean;
  className?: string;
}) {
  const variants: Record<string, string> = {
    primary:
      'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] hover:brightness-105 text-white border border-[#B50404] shadow-[0_8px_18px_rgba(216,6,7,0.26),inset_0_1px_1px_rgba(255,228,160,0.3)]',
    secondary:
      'bg-[#FDF2E2] hover:bg-[#FFF4CC] text-[#4E160F] border border-[#ECCD99]',
    dark: 'bg-[#4E160F] hover:bg-[#3F120C] text-white',
    danger:
      'bg-[#fef2f2] hover:bg-[#fee2e2] text-[#b91c1c] border border-[#fecaca]',
    ghost: 'bg-transparent hover:bg-[#FDF2E2] text-[#5A2918]',
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`h-11 px-4 rounded-full text-xs font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${
        fullWidth ? 'w-full' : ''
      } ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

/**
 * Campo de formulário com rótulo, mensagem de erro inline e dica opcional.
 */
export function UiField({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string | null;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-xs font-bold text-[#4E160F]"
      >
        {label}
      </label>
      {children}
      {hint && !error && (
        <p className="text-[11px] font-normal text-[#7A4F38]">{hint}</p>
      )}
      {error && (
        <p role="alert" className="text-[11px] font-semibold text-[#dc2626]">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Estado vazio com texto útil e botão de ação opcional.
 */
export function UiEmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <div className="bg-[#FDF5EA]/95 rounded-[24px] border border-[#ECCD99] p-7 text-center flex flex-col items-center gap-2.5 shadow-[0_8px_22px_rgba(181,4,4,0.05)]">
      <div className="w-11 h-11 rounded-2xl bg-[#FFF4CC] border border-[#EBC04D] text-[#D80607] flex items-center justify-center">
        {icon || <Inbox className="w-5 h-5" />}
      </div>
      <h3 className="font-display text-sm font-bold text-[#3F120C]">{title}</h3>
      <p className="text-xs font-normal text-[#5A2918] max-w-xs leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-2 px-5 h-10 rounded-full bg-gradient-to-b from-[#EC0908] to-[#B50404] hover:brightness-105 text-white text-xs font-bold cursor-pointer shadow-xs border border-[#B50404]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/**
 * Estado de erro com botão "Tentar de novo".
 */
export function UiErrorState({
  title = 'Não foi possível carregar os dados',
  message = 'Verifique sua conexão ou tente carregar novamente.',
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry: () => void;
}) {
  return (
    <div className="bg-[#FFFBF5] rounded-[24px] border border-[#fecaca] p-6 text-center flex flex-col items-center gap-3 shadow-xs">
      <div className="w-12 h-12 rounded-2xl bg-[#fef2f2] text-[#dc2626] flex items-center justify-center">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <div className="space-y-1">
        <h3 className="font-display text-base font-bold text-[#3F120C]">{title}</h3>
        <p className="text-xs font-normal text-[#5A2918] max-w-xs">{message}</p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="px-5 h-11 rounded-full bg-gradient-to-b from-[#EC0908] to-[#B50404] hover:brightness-105 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer border border-[#B50404]"
      >
        <RefreshCw className="w-4 h-4" />
        Tentar de novo
      </button>
    </div>
  );
}

/**
 * Esqueleto de carregamento reutilizável.
 */
export function UiSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3 animate-pulse" aria-label="Carregando conteúdo">
      <div className="h-32 rounded-[24px] bg-[#F7E4CA] border border-[#ECCD99]" />
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="h-20 rounded-[24px] bg-[#FDF5EA] border border-[#ECCD99]"
        />
      ))}
    </div>
  );
}

/**
 * Seletor segmentado reutilizável (estilo pílula Senhor Pão).
 */
export function UiSegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: string; badge?: number }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1.5 rounded-full bg-[#FBF0E0] border border-[#ECCD99]">
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`flex-1 min-w-fit px-3.5 h-9 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
              active
                ? 'bg-gradient-to-b from-[#EC0908] to-[#B50404] text-white shadow-[0_4px_12px_rgba(216,6,7,0.26)] border border-[#B50404]'
                : 'text-[#4E160F] hover:text-[#D80607]'
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.badge === 'number' && opt.badge > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  active
                    ? 'bg-[#FFD100] text-[#7A0404]'
                    : 'bg-[#FDF2E2] text-[#7A4F38] border border-[#ECCD99]'
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Barra de progresso reutilizável.
 */
export function UiProgressBar({
  percent,
  colorClass = 'bg-gradient-to-r from-[#FFD100] via-[#F59E0B] to-[#E30613]',
}: {
  percent: number;
  colorClass?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="w-full h-3 rounded-full bg-[#EBD3AE] overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

/**
 * Folha / Modal reutilizável nas cores oficiais Senhor Pão.
 */
export function UiSheetModal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[100] bg-[#3F120C]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] bg-[#FFF9F0] border border-[#ECCD99] shadow-2xl overflow-hidden animate-modal-pop max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white border-b-2 border-[#FFD100] flex items-center justify-between shrink-0">
          <h3 className="font-display text-base font-extrabold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4 text-[#3F120C]">{children}</div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Contagem regressiva em tempo real até targetIso.
 */
export function UiCountdown({
  targetIso,
  nowOverrideIso,
  onExpire,
  prefix = '',
}: {
  targetIso: string;
  nowOverrideIso?: string | null;
  onExpire?: () => void;
  prefix?: string;
}) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const nowMs = nowOverrideIso ? new Date(nowOverrideIso).getTime() : Date.now();
  const targetMs = new Date(targetIso).getTime();
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));

  useEffect(() => {
    if (diffSec === 0 && onExpire) {
      onExpire();
    }
  }, [diffSec, onExpire]);

  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;

  return (
    <span className="inline-flex items-center gap-1 tabular-nums font-bold">
      <Clock className="w-3.5 h-3.5" />
      {prefix}
      {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
    </span>
  );
}
