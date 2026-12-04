import React, { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { encodeCode128B } from '../utils/code128';

export const SENHOR_PAO_LOGO_URL =
  '/assets/aistudio/Logo_de_Padaria_Senhor_P_o_a5f44cd4.png';

export const PAGE_BG_IMAGE_URL = '/assets/aistudio/image_ea0fda5c.png';

/**
 * Fundo padrão oficial da Padaria Senhor Pão aplicado em todas as páginas
 * (pergaminho creme suave com 0ms de carregamento; modo escuro para caixa/balcão).
 */
export function BakeryPageBackground({
  darkOverlay = false,
}: {
  darkOverlay?: boolean;
}) {
  if (darkOverlay) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden bg-[#1C120E]"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 20% 10%, rgba(236, 9, 8, 0.14) 0%, transparent 45%), radial-gradient(circle at 85% 90%, rgba(255, 209, 0, 0.08) 0%, transparent 42%)',
          }}
        />
      </div>
    );
  }
  return <SenhorPaoWarmParchmentBg />;
}

/**
 * Fundo pergaminho creme suave com marca d'água sutil de chapéu de chef à direita,
 * fiel ao modelo de Início e Cupons da Padaria Senhor Pão.
 */
export function SenhorPaoWarmParchmentBg() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 18% 12%, #FFF9F0 0%, #FCECD7 46%, #F6DFC2 100%)',
      }}
    >
      {/* Brilho suave no topo esquerdo */}
      <div
        className="absolute -top-24 -left-24 w-96 h-96 rounded-full opacity-60 blur-3xl"
        style={{ background: '#FFFDF9' }}
      />
      {/* Marca d'água sutil de chapéu de chef e bigode na lateral direita */}
      <svg
        viewBox="0 0 260 240"
        fill="none"
        className="absolute -right-10 top-12 w-72 h-72 sm:w-96 sm:h-96 text-[#E6C39C]/35 rotate-[-6deg]"
      >
        <path
          d="M66 122V104C38 99 22 76 28 50C34 25 60 12 85 22C96 2 117 -8 138 -8C159 -8 180 2 191 22C216 12 242 25 248 50C254 76 238 99 210 104V122"
          stroke="currentColor"
          strokeWidth="12"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M62 124C92 116 184 116 214 124C218 134 214 144 204 147C174 139 102 139 72 147C62 144 58 134 62 124Z"
          fill="currentColor"
        />
        <path
          d="M138 176C117 161 90 159 70 172C54 182 40 181 31 170C25 186 38 209 66 213C95 217 120 203 138 187C156 203 181 217 210 213C238 209 251 186 245 170C236 181 222 182 206 172C186 159 159 161 138 176Z"
          fill="currentColor"
        />
      </svg>
    </div>
  );
}

/**
 * Wordmark editorial carmesim Senhor Pão (Chapéu de Chef + Bigode + Letreiro) sobre fundo claro.
 */
export function SenhorPaoCrimsonLogo({ className = '' }: { className?: string }) {
  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <svg
        viewBox="0 0 46 38"
        fill="none"
        aria-hidden="true"
        className="w-10 h-8 sm:w-11 sm:h-9 text-[#A40B0B]"
      >
        <path
          d="M13 19.5V16.8C8.8 16 6.4 12.6 7.3 9C8.2 5.4 12 3.6 15.6 5C17.2 2.2 20 1 23 1C26 1 28.8 2.2 30.4 5C34 3.6 37.8 5.4 38.7 9C39.6 12.6 37.2 16 33 16.8V19.5"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M12.2 20C16.2 18.8 29.8 18.8 33.8 20C34.3 21.4 33.8 22.8 32.5 23.3C28.4 22.2 17.6 22.2 13.5 23.3C12.2 22.8 11.7 21.4 12.2 20Z"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M23 27.6C20.2 25.5 16.4 25.3 13.5 27.1C11.3 28.5 9.3 28.4 8 26.8C7.2 29 9 32.3 13 32.8C17 33.3 20.5 31.4 23 29.2C25.5 31.4 29 33.3 33 32.8C37 32.3 38.8 29 38 26.8C36.7 28.4 34.7 28.5 32.5 27.1C29.6 25.3 25.8 25.5 23 27.6Z"
          fill="currentColor"
        />
      </svg>
      <span
        className="font-script text-[26px] sm:text-[30px] font-bold leading-[0.86] text-[#9E0A0A] tracking-[-0.02em] -mt-0.5"
      >
        Senhor Pão
      </span>
    </div>
  );
}

/**
 * Marca oficial da Padaria Senhor Pão (imagem oficial).
 */
export function SenhorPaoChefMark({ className = 'h-12 w-auto' }: { className?: string }) {
  return (
    <img
      src={SENHOR_PAO_LOGO_URL}
      alt="Senhor Pão — Panificadora e Confeitaria"
      className={`${className} object-contain select-none`}
    />
  );
}

/**
 * Wordmark oficial Senhor Pão compatível com OnboardingView e PerfilView.
 */
export function SenhorPaoWordmark({
  compact = false,
  className = '',
}: {
  inverted?: boolean;
  compact?: boolean;
  className?: string;
}) {
  return (
    <img
      src={SENHOR_PAO_LOGO_URL}
      alt="Senhor Pão — Panificadora e Confeitaria"
      className={`${compact ? 'h-11' : 'h-16 sm:h-20'} w-auto object-contain select-none drop-shadow-xs ${className}`}
    />
  );
}

export function SenhorPaoLogo({
  size = 'md',
  showSubtitle = false,
  inverted = false,
  className,
}: {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  inverted?: boolean;
  className?: string;
}) {
  const heightClass =
    className ?? (size === 'sm' ? 'h-11 w-auto' : size === 'lg' ? 'h-24 w-auto' : 'h-16 w-auto');

  return (
    <div className="inline-flex flex-col items-center select-none">
      <img
        src={SENHOR_PAO_LOGO_URL}
        alt="Senhor Pão — Panificadora e Confeitaria"
        className={`${heightClass} object-contain drop-shadow-xs`}
      />
      {showSubtitle && (
        <span
          className={`mt-1 text-[11px] font-bold tracking-[0.06em] uppercase ${
            inverted ? 'text-white/90' : 'text-[#57534E]'
          }`}
        >
          Panificadora e Confeitaria
        </span>
      )}
    </div>
  );
}

export function SenhorPaoHeaderBrand({
  subtitle,
}: {
  subtitle?: string;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none min-w-0 shrink-0">
      <img
        src={SENHOR_PAO_LOGO_URL}
        alt="Senhor Pão — Panificadora e Confeitaria"
        className="h-11 w-auto object-contain shrink-0"
      />
      {subtitle && (
        <span className="hidden sm:inline-block pl-2.5 border-l border-[#ECCD99] text-[11.5px] font-bold text-[#7A4F38] whitespace-nowrap">
          {subtitle}
        </span>
      )}
    </div>
  );
}

export function BarcodeSVG({
  value,
  height = 84,
  fgColor = '#000000',
  bgColor = '#FFFFFF',
  showText = true,
  className = 'w-full max-w-[290px]',
}: {
  value: string;
  height?: number;
  fgColor?: string;
  bgColor?: string;
  showText?: boolean;
  className?: string;
}) {
  // Padrão oficial ISO/IEC 15417 Code-128B (lido por leitores ópticos/laser reais de PDV)
  const rawClean = (value || 'SP-8421').trim();
  const encoded = encodeCode128B(rawClean || 'SP-8421');
  const viewBoxWidth = encoded.totalWidth;
  const barTop = 6;
  const barHeight = Math.max(36, height - 12);

  return (
    <div className={`flex flex-col items-center select-none ${className}`}>
      <svg
        viewBox={`0 0 ${viewBoxWidth} ${height}`}
        className="w-full h-auto block rounded-lg"
        role="img"
        aria-label={`Código de barras Code-128 ${encoded.text}`}
        data-code128-value={encoded.text}
        shapeRendering="crispEdges"
        preserveAspectRatio="xMidYMid meet"
      >
        <rect
          x={0}
          y={0}
          width={viewBoxWidth}
          height={height}
          fill={bgColor === 'transparent' ? '#FFFFFF' : bgColor}
        />
        {encoded.bars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y={barTop}
            width={bar.width}
            height={barHeight}
            fill={fgColor}
            data-bar="1"
          />
        ))}
      </svg>
      {showText && (
        <span className="mt-1.5 font-mono text-[11.5px] font-extrabold tracking-[0.18em] text-[#3F120C] uppercase">
          {encoded.text}
        </span>
      )}
    </div>
  );
}

export function buildDynamicMemberQrPayload(
  memberId: string,
  codigoCartao: string,
  nowMs: number,
  windowSeconds: number
): { payload: string; secondsLeft: number; token: string } {
  const slot = Math.floor(nowMs / (windowSeconds * 1000));
  const secondsElapsed = Math.floor((nowMs % (windowSeconds * 1000)) / 1000);
  const secondsLeft = Math.max(1, windowSeconds - secondsElapsed);
  let hash = 2166136261;
  const raw = `${memberId}|${codigoCartao}|${slot}`;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const token = Math.abs(hash)
    .toString(36)
    .toUpperCase()
    .slice(0, 6)
    .padStart(6, '0');
  return {
    payload: `SP-MEM:${codigoCartao}:${token}`,
    secondsLeft,
    token,
  };
}

export function DynamicMemberQr({
  memberId,
  codigoCartao,
  memberName,
  windowSeconds = 90,
  compact = false,
}: {
  memberId: string;
  codigoCartao: string;
  memberName?: string;
  windowSeconds?: number;
  size?: number;
  compact?: boolean;
}) {
  const [tickMs, setTickMs] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTickMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { secondsLeft, token } = buildDynamicMemberQrPayload(
    memberId,
    codigoCartao,
    tickMs,
    windowSeconds
  );

  const handleCopy = () => {
    navigator.clipboard?.writeText(codigoCartao).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      <div className="relative w-full max-w-[330px] p-3.5 bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] shadow-[0_8px_22px_rgba(181,4,4,0.08)] flex justify-center">
        <span className="pointer-events-none absolute top-2 left-2 w-4 h-4 border-t-[3px] border-l-[3px] border-[#D80607] rounded-tl-md" />
        <span className="pointer-events-none absolute top-2 right-2 w-4 h-4 border-t-[3px] border-r-[3px] border-[#D80607] rounded-tr-md" />
        <span className="pointer-events-none absolute bottom-2 left-2 w-4 h-4 border-b-[3px] border-l-[3px] border-[#D80607] rounded-bl-md" />
        <span className="pointer-events-none absolute bottom-2 right-2 w-4 h-4 border-b-[3px] border-r-[3px] border-[#D80607] rounded-br-md" />
        <BarcodeSVG value={codigoCartao} height={88} fgColor="#000000" bgColor="#FFFFFF" />
      </div>
      {!compact && (
        <div className="flex flex-col items-center gap-1.5 text-center">
          {memberName && (
            <p className="font-display text-xs font-bold text-[#3F120C]">{memberName}</p>
          )}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[#FDF2E2] border border-[#ECCD99]">
            <span className="font-mono text-xs font-extrabold text-[#3F120C] tracking-wide">
              {codigoCartao}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="text-[#D80607] hover:text-[#9E0303] p-0.5 cursor-pointer"
              title="Copiar código do cartão"
              aria-label="Copiar código do cartão"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <p className="text-[11px] font-semibold text-[#7A4F38] inline-flex items-center gap-1.5 tabular-nums">
            <RefreshCw className="w-3 h-3 text-[#D80607]" />
            Code-128 oficial • Token {token} ({secondsLeft}s)
          </p>
        </div>
      )}
    </div>
  );
}

export function ReservationQr({
  code,
}: {
  code: string;
  size?: number;
}) {
  return (
    <div className="relative px-4 py-3.5 bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] shadow-[0_8px_20px_rgba(181,4,4,0.08)] inline-flex justify-center">
      <span className="pointer-events-none absolute top-2 left-2 w-3.5 h-3.5 border-t-[2.5px] border-l-[2.5px] border-[#D80607] rounded-tl-sm" />
      <span className="pointer-events-none absolute top-2 right-2 w-3.5 h-3.5 border-t-[2.5px] border-r-[2.5px] border-[#D80607] rounded-tr-sm" />
      <span className="pointer-events-none absolute bottom-2 left-2 w-3.5 h-3.5 border-b-[2.5px] border-l-[2.5px] border-[#D80607] rounded-bl-sm" />
      <span className="pointer-events-none absolute bottom-2 right-2 w-3.5 h-3.5 border-b-[2.5px] border-r-[2.5px] border-[#D80607] rounded-br-sm" />
      <BarcodeSVG value={code} height={74} fgColor="#000000" bgColor="#FFFFFF" />
    </div>
  );
}
