import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  ScanFace,
  ShieldCheck,
} from 'lucide-react';
import { SENHOR_PAO_LOGO_URL } from './BrandAssets';
import {
  authenticateWithBiometrics,
  checkBiometricAvailability,
  type BiometricAvailability,
} from '../services/biometricAuthService';

interface BiometricGateScreenProps {
  memberName?: string;
  emailMasked?: string;
  hasSavedAccount: boolean;
  onSuccess: () => void;
  onUsePassword: () => void;
}

type ScanState = 'idle' | 'checking' | 'scanning' | 'verified' | 'error';

export function BiometricGateScreen({
  memberName,
  emailMasked,
  hasSavedAccount,
  onSuccess,
  onUsePassword,
}: BiometricGateScreenProps) {
  const [availability, setAvailability] = useState<BiometricAvailability | null>(
    null
  );
  const [scanState, setScanState] = useState<ScanState>('checking');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const autoTriggeredRef = useRef(false);
  const successTimerRef = useRef<number | null>(null);

  const runBiometricVerification = useCallback(async () => {
    setErrorMessage(null);
    setScanState('scanning');

    const result = await authenticateWithBiometrics({
      reason: memberName
        ? `Confirme sua identidade para entrar como ${memberName}`
        : 'Confirme sua identidade para entrar no Clube Senhor Pão',
    });

    if (result.success) {
      setScanState('verified');
      successTimerRef.current = window.setTimeout(() => {
        onSuccess();
      }, 420);
      return;
    }

    if (result.fallbackRequested) {
      onUsePassword();
      return;
    }

    setScanState('error');
    setErrorMessage(
      result.errorMessage ||
        'Não foi possível validar sua biometria. Tente novamente ou entre com senha.'
    );
  }, [memberName, onSuccess, onUsePassword]);

  useEffect(() => {
    let active = true;

    checkBiometricAvailability().then((info) => {
      if (!active) return;
      setAvailability(info);

      if (!info.isAvailable) {
        onUsePassword();
        return;
      }

      setScanState('idle');

      if (info.isNative && !autoTriggeredRef.current) {
        autoTriggeredRef.current = true;
        void runBiometricVerification();
      }
    });

    return () => {
      active = false;
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
      }
    };
  }, [onUsePassword, runBiometricVerification]);

  const iconKind = availability?.meta.iconKind ?? 'fingerprint';
  const biometryLabel = availability?.meta.label ?? 'Biometria do Dispositivo';
  const shortLabel = availability?.meta.shortLabel ?? 'Biometria';
  const isBusy = scanState === 'checking' || scanState === 'scanning';
  const isVerified = scanState === 'verified';

  const initials = (memberName || 'SP')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      data-testid="biometric-gate-screen"
      className="relative z-10 min-h-screen w-full bg-transparent text-[#3F120C] pt-safe pb-safe flex flex-col items-center justify-center px-5 py-8"
    >
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[420px] bg-[#FFFBF5]/96 backdrop-blur-xs rounded-[30px] border border-[#ECCD99] shadow-[0_20px_54px_rgba(181,4,4,0.14)] overflow-hidden"
      >
        {/* Faixa Vermelho Oficial + Dourado no topo do card */}
        <div className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] px-6 py-5 border-b-[3px] border-[#FFD100] flex flex-col items-center text-white">
          <img
            src={SENHOR_PAO_LOGO_URL}
            alt="Senhor Pão — Panificadora e Confeitaria"
            className="h-14 w-auto object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.24)]"
          />
          <p className="mt-2 text-[10.5px] font-bold tracking-[0.18em] uppercase text-[#FFF4CC]">
            Acesso Rápido e Seguro
          </p>
        </div>

        <div className="p-7 sm:p-8 flex flex-col items-center text-center">
          <h1 className="font-display text-[24px] font-extrabold tracking-[-0.025em] text-[#7A0404] leading-tight">
            {isVerified
              ? 'Identidade confirmada!'
              : hasSavedAccount && memberName
              ? `Olá, ${memberName.split(' ')[0]}`
              : 'Entrar com Biometria'}
          </h1>

          <p className="mt-1.5 text-[13.5px] text-[#5A2918] leading-relaxed max-w-[300px]">
            {isVerified
              ? 'Abrindo sua carteira de pontos e cupons...'
              : `Use ${biometryLabel} para acessar o Clube Senhor Pão sem digitar sua senha.`}
          </p>

          {memberName && (
            <div className="mt-5 w-full rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] px-4 py-3 flex items-center gap-3 text-left">
              <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#EC0908] to-[#9E0303] text-white text-xs font-bold flex items-center justify-center shrink-0 border border-[#FFD100]/50">
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-[#3F120C] truncate">
                  {memberName}
                </p>
                {emailMasked && (
                  <p className="text-[11.5px] font-medium text-[#7A4F38] truncate">
                    {emailMasked}
                  </p>
                )}
              </div>
              <ShieldCheck className="w-4 h-4 text-[#D80607] shrink-0" />
            </div>
          )}

          <div className="my-7 relative flex items-center justify-center">
            {scanState === 'scanning' && (
              <>
                <motion.span
                  aria-hidden="true"
                  initial={{ scale: 0.9, opacity: 0.6 }}
                  animate={{ scale: 1.48, opacity: 0 }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: 'easeOut' }}
                  className="absolute w-24 h-24 rounded-full border-2 border-[#D80607]"
                />
                <motion.span
                  aria-hidden="true"
                  initial={{ scale: 0.9, opacity: 0.45 }}
                  animate={{ scale: 1.32, opacity: 0 }}
                  transition={{
                    duration: 1.1,
                    delay: 0.35,
                    repeat: Infinity,
                    ease: 'easeOut',
                  }}
                  className="absolute w-24 h-24 rounded-full bg-[#D80607]/15"
                />
              </>
            )}

            <button
              type="button"
              disabled={isBusy || isVerified}
              onClick={() => void runBiometricVerification()}
              aria-label={`Autenticar com ${biometryLabel}`}
              className={`relative z-10 w-24 h-24 rounded-full border-2 flex items-center justify-center transition-all duration-200 active:scale-95 cursor-pointer ${
                isVerified
                  ? 'bg-[#ECFDF5] border-[#10B981] text-[#059669] shadow-[0_10px_28px_rgba(16,185,129,0.22)]'
                  : scanState === 'scanning'
                  ? 'bg-[#FDF2E2] border-[#D80607] text-[#D80607] shadow-[0_12px_30px_rgba(216,6,7,0.24)]'
                  : 'bg-[#FFF9F0] border-[#ECCD99] hover:border-[#D80607] text-[#D80607] shadow-[0_12px_28px_rgba(181,4,4,0.12)]'
              }`}
            >
              {isVerified ? (
                <motion.div
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                >
                  <CheckCircle2 className="w-11 h-11" />
                </motion.div>
              ) : iconKind === 'face' ? (
                <ScanFace className="w-11 h-11 stroke-[1.75]" />
              ) : (
                <Fingerprint className="w-11 h-11 stroke-[1.75]" />
              )}
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mb-4 w-full p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[12px] font-semibold text-[#B91C1C]"
            >
              {errorMessage}
            </div>
          )}

          <button
            type="button"
            disabled={isBusy || isVerified}
            onClick={() => void runBiometricVerification()}
            className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 disabled:opacity-60 active:scale-[0.99] text-white text-[14.5px] font-bold flex items-center justify-center gap-2 shadow-[0_10px_22px_rgba(216,6,7,0.26),inset_0_1px_1px_rgba(255,228,160,0.35)] transition-all cursor-pointer"
          >
            <span>
              {scanState === 'scanning'
                ? `Validando ${shortLabel}...`
                : isVerified
                ? 'Liberando acesso...'
                : `Confirmar com ${shortLabel}`}
            </span>
            {!isBusy && !isVerified && <ArrowRight className="w-4 h-4" />}
          </button>

          <button
            type="button"
            disabled={isVerified}
            onClick={onUsePassword}
            className="mt-3 w-full h-11 rounded-full border border-[#ECCD99] bg-[#FDF2E2] hover:bg-[#FFF4CC] text-[13.5px] font-semibold text-[#4E160F] flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <KeyRound className="w-4 h-4 text-[#D80607]" />
            <span>Entrar com e-mail, senha ou cadastro</span>
          </button>

          <p className="mt-4 text-[11px] font-medium text-[#7A4F38]">
            Protegido via Capacitor Biometric Auth · Seus dados permanecem no
            dispositivo
          </p>
        </div>
      </motion.div>
    </div>
  );
}
