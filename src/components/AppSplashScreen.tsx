import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BakeryPageBackground, SENHOR_PAO_LOGO_URL } from './BrandAssets';
import {
  getKnobAngleDeg,
  getOvenTemperature,
  getSplashStage,
} from '../utils/authFlowHelpers';

interface AppSplashScreenProps {
  onComplete: () => void;
  durationMs?: number;
}

const DIAL_CENTER = 132;
const ARC_RADIUS = 94;
const FULL_CIRCUMFERENCE = 2 * Math.PI * ARC_RADIUS;
const ARC_LENGTH = FULL_CIRCUMFERENCE * 0.75;

const TEMP_MARKS = [
  { label: '0°', angleDeg: -135, threshold: 0 },
  { label: '100°', angleDeg: -45, threshold: 33 },
  { label: '180°', angleDeg: 45, threshold: 66 },
  { label: '220°', angleDeg: 135, threshold: 96 },
] as const;

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleFromTopDeg: number
) {
  const rad = ((angleFromTopDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

export function AppSplashScreen({
  onComplete,
  durationMs = 2150,
}: AppSplashScreenProps) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const effectiveDuration = prefersReducedMotion ? 550 : durationMs;
    const startTime = performance.now();
    let frameId = 0;
    let completeTimer: number | undefined;
    let cancelled = false;

    const tick = (now: number) => {
      if (cancelled) return;
      const elapsed = Math.max(0, now - startTime);
      const t = Math.max(0, Math.min(1, elapsed / effectiveDuration));
      const eased =
        t < 0.5
          ? 2 * t * t
          : 1 - Math.pow(-2 * t + 2, 2.4) / 2;
      const nextValue = Math.max(0, Math.min(100, Math.round(eased * 100)));
      setProgress(nextValue);

      if (t < 1) {
        frameId = window.requestAnimationFrame(tick);
      } else {
        completeTimer = window.setTimeout(() => {
          if (!cancelled) onComplete();
        }, prefersReducedMotion ? 100 : 260);
      }
    };

    frameId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frameId);
      if (completeTimer !== undefined) {
        window.clearTimeout(completeTimer);
      }
    };
  }, [durationMs, onComplete]);

  const stage = getSplashStage(progress);
  const knobAngle = getKnobAngleDeg(progress);
  const ovenTemp = getOvenTemperature(progress);
  const activeArcLength = (progress / 100) * ARC_LENGTH;
  const heatIntensity = progress / 100;

  return (
    <div
      data-testid="app-splash-screen"
      role="status"
      aria-live="polite"
      aria-label={`Carregando aplicativo Senhor Pão: ${progress}% (${ovenTemp}°C)`}
      className="fixed inset-0 z-50 min-h-screen w-full bg-transparent text-[#3F120C] flex flex-col items-center justify-between overflow-hidden select-none"
    >
      <BakeryPageBackground />

      {/* Header discreto sobre o fundo pergaminho */}
      <div className="relative z-10 w-full pt-safe">
        <div className="px-6 pt-5 pb-3 text-center">
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="text-[11px] font-bold tracking-[0.22em] uppercase text-[#7A4F38]"
          >
            Padaria Senhor Pão · Parnaíba · PI
          </motion.div>
        </div>
      </div>

      {/* Dynamic oven warmth radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background: `radial-gradient(circle at 50% 48%, rgba(236, 9, 8, ${
            0.05 + heatIntensity * 0.09
          }) 0%, rgba(255, 209, 0, ${
            0.06 + heatIntensity * 0.08
          }) 40%, rgba(255, 249, 240, 0) 72%)`,
        }}
      />

      {/* Center Physical Rotary Oven Knob Loader */}
      <div className="relative z-10 flex flex-col items-center px-6">
        <div
          aria-hidden="true"
          className="relative h-7 w-24 mb-1 flex items-end justify-center gap-3 overflow-visible transition-opacity duration-300"
          style={{ opacity: progress > 30 ? Math.min(1, (progress - 30) / 35) : 0 }}
        >
          {[0, 1, 2].map((i) => (
            <motion.svg
              key={i}
              width="12"
              height="26"
              viewBox="0 0 12 28"
              fill="none"
              animate={{
                opacity: [0, 0.72, 0],
                y: [8, -6, -15],
              }}
              transition={{
                duration: 1.65,
                repeat: Infinity,
                delay: i * 0.28,
                ease: 'easeInOut',
              }}
              className="text-[#D80607]"
            >
              <path
                d={
                  i === 1
                    ? 'M6 26C3 20 9 14 6 8C4.5 5 5.5 2 6 1'
                    : 'M6 25C9 19 3 13 6 7C7.5 4.5 6.5 2.5 6 1.5'
                }
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeOpacity={i === 1 ? '0.85' : '0.55'}
              />
            </motion.svg>
          ))}
        </div>

        {/* Rotary Oven Dial Assembly (264x264) */}
        <div className="relative w-[264px] h-[264px] flex items-center justify-center">
          <svg
            aria-hidden="true"
            viewBox="0 0 264 264"
            className="absolute inset-0 w-full h-full overflow-visible"
          >
            <defs>
              <linearGradient
                id="oven-heat-gradient"
                x1="0%"
                y1="100%"
                x2="100%"
                y2="0%"
              >
                <stop offset="0%" stopColor="#FFD100" />
                <stop offset="52%" stopColor="#EC0908" />
                <stop offset="100%" stopColor="#9E0303" />
              </linearGradient>
            </defs>

            <circle
              cx={DIAL_CENTER}
              cy={DIAL_CENTER}
              r="86"
              fill="#FDF2E2"
              stroke="#ECCD99"
              strokeWidth="1.25"
            />

            <circle
              cx={DIAL_CENTER}
              cy={DIAL_CENTER}
              r={ARC_RADIUS}
              fill="none"
              stroke="#EFE0CE"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH} ${FULL_CIRCUMFERENCE}`}
              transform={`rotate(135 ${DIAL_CENTER} ${DIAL_CENTER})`}
            />

            <circle
              cx={DIAL_CENTER}
              cy={DIAL_CENTER}
              r={ARC_RADIUS}
              fill="none"
              stroke="url(#oven-heat-gradient)"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeDasharray={`${activeArcLength} ${FULL_CIRCUMFERENCE}`}
              transform={`rotate(135 ${DIAL_CENTER} ${DIAL_CENTER})`}
            />

            {Array.from({ length: 19 }).map((_, idx) => {
              const tickAngle = -135 + idx * 15;
              const isMajor = idx % 3 === 0;
              const passed = tickAngle <= knobAngle + 1;
              const p1 = polarToCartesian(
                DIAL_CENTER,
                DIAL_CENTER,
                isMajor ? 102 : 104,
                tickAngle
              );
              const p2 = polarToCartesian(
                DIAL_CENTER,
                DIAL_CENTER,
                isMajor ? 111 : 109,
                tickAngle
              );
              return (
                <line
                  key={idx}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={passed ? '#D80607' : '#DFC3A6'}
                  strokeWidth={isMajor ? '2.2' : '1.4'}
                  strokeLinecap="round"
                />
              );
            })}

            {TEMP_MARKS.map((mark) => {
              const pos = polarToCartesian(
                DIAL_CENTER,
                DIAL_CENTER,
                123,
                mark.angleDeg
              );
              const reached = progress >= mark.threshold;
              return (
                <text
                  key={mark.label}
                  x={pos.x}
                  y={pos.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={reached ? '#B50404' : '#8E6552'}
                  fontSize="10.5"
                  fontWeight="700"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {mark.label}
                </text>
              );
            })}
          </svg>

          <div
            aria-hidden="true"
            className="absolute bottom-[18px] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1"
          >
            <span
              className="w-2.5 h-2.5 rounded-full border border-white transition-colors duration-200"
              style={{
                backgroundColor: progress > 6 ? '#D80607' : '#D6C2AE',
                boxShadow:
                  progress > 6
                    ? `0 0 ${4 + heatIntensity * 8}px rgba(216, 6, 7, ${
                        0.45 + heatIntensity * 0.45
                      })`
                    : 'none',
              }}
            />
            <span className="font-mono text-[8.5px] font-bold tracking-[0.18em] text-[#5A2918]">
              FORNO
            </span>
          </div>

          <motion.div
            initial={{ scale: 0.86, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{
              type: 'spring',
              stiffness: 230,
              damping: 22,
            }}
            className="relative w-[156px] h-[156px] flex items-center justify-center"
          >
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-full flex items-center justify-center will-change-transform"
              style={{
                transform: `rotate(${knobAngle}deg)`,
                background:
                  'linear-gradient(145deg, #FFFBF5 0%, #F7EBDC 55%, #EBD4BC 100%)',
                boxShadow:
                  '0 14px 30px rgba(38, 20, 13, 0.14), 0 4px 12px rgba(180, 14, 13, 0.14), inset 0 2px 3px rgba(255, 255, 255, 0.95), inset 0 -3px 6px rgba(154, 93, 60, 0.16)',
                border: '1.5px solid #EBD4BC',
              }}
            >
              <svg
                viewBox="0 0 156 156"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                {Array.from({ length: 24 }).map((_, i) => {
                  const deg = i * 15;
                  return (
                    <line
                      key={i}
                      x1="78"
                      y1="4.5"
                      x2="78"
                      y2="9.5"
                      stroke="#CBB39C"
                      strokeOpacity="0.7"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      transform={`rotate(${deg} 78 78)`}
                    />
                  );
                })}
              </svg>

              <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 flex flex-col items-center">
                <div
                  className="w-3 h-3 rotate-45 rounded-[2px] bg-[#D80607] border-t border-l border-[#FFD100] shadow-xs"
                  style={{ marginBottom: '-6px' }}
                />
                <div className="w-2.5 h-6 rounded-full bg-gradient-to-b from-[#EC0908] via-[#CD0506] to-[#9E0303] shadow-[0_2px_6px_rgba(181,4,4,0.4)] border border-white/40" />
              </div>
            </div>

            {/* Centro em Vermelho Oficial destacando a Logo Senhor Pão */}
            <div className="relative z-10 w-[108px] h-[108px] rounded-full bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-2 border-[#FFD100] shadow-[inset_0_2px_6px_rgba(0,0,0,0.20),0_4px_12px_rgba(181,4,4,0.25)] flex items-center justify-center p-3 overflow-hidden">
              <img
                src={SENHOR_PAO_LOGO_URL}
                alt="Senhor Pão — Panificadora e Confeitaria"
                className="w-full h-full object-contain relative z-10 drop-shadow-xs"
              />

              <motion.div
                aria-hidden="true"
                initial={{ x: '-140%', opacity: 0 }}
                animate={{ x: '160%', opacity: [0, 0.55, 0] }}
                transition={{
                  duration: 1.1,
                  delay: 0.55,
                  ease: 'easeInOut',
                }}
                className="pointer-events-none absolute inset-y-0 w-10 -skew-x-20 bg-gradient-to-r from-transparent via-[#FFFBF5]/60 to-transparent z-20"
              />
            </div>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="mt-4 text-center px-5 py-2.5 rounded-2xl bg-[#FFFBF5]/92 backdrop-blur-xs border border-[#ECCD99] shadow-2xs"
        >
          <h1 className="font-display text-[28px] font-extrabold tracking-[-0.03em] text-[#7A0404] leading-tight">
            Senhor Pão
          </h1>
          <p className="font-script text-xl text-[#D80607] leading-tight mt-0.5">
            Sempre uma delícia para você!
          </p>
        </motion.div>
      </div>

      {/* Bottom Staged Oven Temperature & Progress Bar */}
      <div className="relative z-10 w-full max-w-[300px] pb-8 pb-safe px-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="w-full flex flex-col items-center gap-2 rounded-2xl bg-[#FFFBF5]/95 backdrop-blur-xs border border-[#ECCD99] px-4 py-3 shadow-[0_10px_24px_rgba(181,4,4,0.10)]"
        >
          <div className="w-full flex items-center justify-between gap-2 text-[12px]">
            <div className="min-h-[24px] flex items-center">
              <AnimatePresence mode="wait">
                <motion.span
                  key={stage.label}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.18 }}
                  className="font-bold text-[#3F120C] leading-snug"
                >
                  {stage.label}
                </motion.span>
              </AnimatePresence>
            </div>
            <span className="font-mono text-[12px] font-bold tabular-nums text-[#D80607] shrink-0">
              {ovenTemp}°C
            </span>
          </div>

          <div className="w-full h-2.5 rounded-full bg-[#EBD3AE] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FFD100] via-[#F59E0B] to-[#E30613]"
              style={{ width: `${progress}%` }}
            />
          </div>

          <p className="text-[11px] font-medium text-[#5A2918] text-center">
            {stage.sublabel}
          </p>
        </motion.div>
      </div>
    </div>
  );
}
