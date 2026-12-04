import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  MailCheck,
  MapPin,
  Barcode,
  Sparkles,
  TicketPercent,
  User,
} from 'lucide-react';
import {
  ehMaiorDeIdade,
  formatBRL,
  formatCpfInput,
  formatPhoneBR,
  getEffectiveNow,
  normalizeDigits,
  validarCPF,
} from '../domain/loyaltyDomain';
import type { AppDatabase, StaffUser } from '../domain/types';
import type { AppRoute } from '../navigation/useRoute';
import {
  alterarEmailVerificacao,
  cadastrarCliente,
  loginCliente,
  loginEquipe,
  recuperarSenhaSimulada,
  reenviarCodigoEmail,
  solicitarRecuperacaoSenha,
  verificarEmailConta,
} from '../services/loyaltyService';
import {
  changePendingEmailCloud,
  checkGoogleRedirectCloud,
  completeGoogleProfileCloud,
  confirmPasswordResetCloud,
  type GoogleLoginCloudResponse,
  loginClientCloud,
  loginWithAppleCloud,
  loginWithGoogleCloud,
  registerClientCloud,
  requestPasswordResetCloud,
  resendEmailVerificationCloud,
  setPending2faToken,
  verifyEmailCloud,
} from '../services/cloudSyncService';
import { Admin2faChallenge } from './Admin2faChallenge';
import {
  evaluatePasswordStrength,
  formatBirthMask,
  parseBirthMaskToYmd,
} from '../utils/authFlowHelpers';
import { Capacitor } from '@capacitor/core';
import { APP_CONFIG } from '../config/env';
import { UiCountdown } from './ui';
import { SENHOR_PAO_LOGO_URL } from './BrandAssets';

type AuthStep =
  | 'login'
  | 'register'
  | 'verify-email'
  | 'complete-google-profile'
  | 'admin-2fa'
  | 'forgot-request'
  | 'forgot-sent'
  | 'reset-password';

interface AuthViewProps {
  db: AppDatabase;
  onAuthenticated: (
    nextDb: AppDatabase,
    accountId: string,
    memberId: string
  ) => void;
  onStaffAuthenticated?: (nextDb: AppDatabase, staff: StaffUser) => void;
  onDbChange: (nextDb: AppDatabase) => void;
  onOpenLegalRoute: (
    route: Extract<AppRoute, 'termos' | 'privacidade' | 'regulamento'>
  ) => void;
  onOpenBiometricGate?: () => void;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-[18px] h-[18px] shrink-0 fill-[#181715]"
      aria-hidden="true"
    >
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

const STEP_TRANSITION = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1] as const,
};

export function AuthView({
  db,
  onAuthenticated,
  onStaffAuthenticated,
  onDbChange,
  onOpenLegalRoute,
  onOpenBiometricGate,
}: AuthViewProps) {
  const [step, setStep] = useState<AuthStep>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      if (
        path === '/cadastro' ||
        params.get('auth') === 'register' ||
        params.get('ref')
      ) {
        return 'register';
      }
    }
    return 'login';
  });

  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const submitTimerRef = useRef<number | null>(null);

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [lockedUntilIso, setLockedUntilIso] = useState<string | null>(null);
  const [socialNotice, setSocialNotice] = useState<string | null>(null);

  // Cadastro state
  const [fullName, setFullName] = useState('');
  const [cpf, setCpf] = useState('');
  const [birthDateMasked, setBirthDateMasked] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [referralCode, setReferralCode] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return (params.get('ref') || '').toUpperCase();
    }
    return '';
  });
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Confirmação de e-mail (6 dígitos)
  const [pendingAccountId, setPendingAccountId] = useState<string | null>(null);
  const [pendingMemberId, setPendingMemberId] = useState<string | null>(null);
  const [simulatedEmailCode, setSimulatedEmailCode] = useState<string>('');
  const [codeInput, setCodeInput] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [changingEmail, setChangingEmail] = useState(false);
  const [newEmailDraft, setNewEmailDraft] = useState('');
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  // Esqueci minha senha
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotEmailFound, setForgotEmailFound] = useState('');
  const [forgotDevPreviewCode, setForgotDevPreviewCode] = useState('');
  const [resetCodeInput, setResetCodeInput] = useState('');
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);

  // Google Sign-In completar perfil / Desafio Admin 2FA
  const [googlePendingContext, setGooglePendingContext] = useState<{
    accountId: string;
    memberId: string;
    email: string;
  } | null>(null);
  const [admin2faChallenge, setAdmin2faChallenge] = useState<{
    pending2faToken: string;
    needsEnrollment: boolean;
    maskedEmail: string;
    staffName?: string;
  } | null>(null);

  const now = getEffectiveNow(db);

  useEffect(() => {
    return () => {
      if (submitTimerRef.current !== null) {
        window.clearTimeout(submitTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  const birthYmd = parseBirthMaskToYmd(birthDateMasked);
  const isMinorWarning = birthYmd !== null && !ehMaiorDeIdade(birthYmd, now);
  const isCpfValid = normalizeDigits(cpf).length === 11 && validarCPF(cpf);
  const passwordStrength = evaluatePasswordStrength(regPassword);

  const findLockedAccount = (input: string) => {
    const raw = input.trim();
    if (!raw) return undefined;
    if (raw.includes('@')) {
      return db.accounts.find(
        (a) => !a.excluida && a.email.toLowerCase() === raw.toLowerCase()
      );
    }
    const d = normalizeDigits(raw);
    if (d.length === 11) {
      return db.accounts.find((a) => !a.excluida && a.cpfDigits === d);
    }
    return undefined;
  };

  const runWithBriefLoading = (actionKey: string, callback: () => void) => {
    setBusy(true);
    setBusyAction(actionKey);
    submitTimerRef.current = window.setTimeout(() => {
      setBusy(false);
      setBusyAction(null);
      callback();
    }, 320);
  };

  const processGoogleCloudResponse = (res: {
    ok: boolean;
    data?: GoogleLoginCloudResponse;
    error?: string;
  }) => {
    if (!res.ok || !res.data) {
      setLoginError(res.error || 'Não foi possível concluir o login com Google.');
      return;
    }
    if (res.data.redirected) {
      return;
    }
    if (res.data.requires2fa && res.data.pending2faToken) {
      setAdmin2faChallenge({
        pending2faToken: res.data.pending2faToken,
        needsEnrollment: Boolean(res.data.needsEnrollment),
        maskedEmail: res.data.maskedEmail || res.data.user?.email || 'seu e-mail',
        staffName: res.data.user?.displayName || res.data.user?.email,
      });
      setStep('admin-2fa');
      return;
    }
    if (
      res.data.requiresProfileCompletion &&
      res.data.db &&
      res.data.accountId &&
      res.data.memberId
    ) {
      onDbChange(res.data.db);
      setGooglePendingContext({
        accountId: res.data.accountId,
        memberId: res.data.memberId,
        email: res.data.profileDraft?.email || res.data.user.email,
      });
      setFullName(res.data.profileDraft?.nome || res.data.user.displayName || '');
      setEmail(res.data.profileDraft?.email || res.data.user.email);
      setPhone(res.data.profileDraft?.telefone || '');
      setCpf('');
      setBirthDateMasked('');
      setAcceptedTerms(false);
      setRegError(null);
      setStep('complete-google-profile');
      return;
    }
    if (res.data.db && res.data.accountId && res.data.memberId) {
      onAuthenticated(res.data.db, res.data.accountId, res.data.memberId);
      return;
    }
    setLoginError('Resposta incompleta ao validar conta Google.');
  };

  useEffect(() => {
    let active = true;
    void checkGoogleRedirectCloud()
      .then((res) => {
        if (!active || !res) return;
        processGoogleCloudResponse(res);
      })
      .catch(() => {
        // ignore redirect read failures
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setLoginError(null);
    setResetSuccessMsg(null);
    setSocialNotice(null);

    if (!identifier.trim() || !password.trim()) {
      setLoginError('Informe seu e-mail ou CPF e sua senha.');
      return;
    }

    setBusy(true);
    setBusyAction('login');
    try {
      const cloudRes = await loginClientCloud(identifier, password);
      if (cloudRes.ok && cloudRes.data) {
        setLockedUntilIso(null);
        if (cloudRes.data.requires2fa && cloudRes.data.pending2faToken) {
          setAdmin2faChallenge({
            pending2faToken: cloudRes.data.pending2faToken,
            needsEnrollment: Boolean(cloudRes.data.needsEnrollment),
            maskedEmail: cloudRes.data.maskedEmail || 'seu e-mail administrativo',
            staffName: cloudRes.data.staff?.nome,
          });
          setStep('admin-2fa');
          return;
        }
        if (
          cloudRes.data.kind === 'staff' &&
          cloudRes.data.staff &&
          cloudRes.data.db &&
          onStaffAuthenticated
        ) {
          onStaffAuthenticated(cloudRes.data.db, cloudRes.data.staff);
          return;
        }
        if (
          cloudRes.data.accountId &&
          cloudRes.data.memberId &&
          cloudRes.data.db
        ) {
          if (cloudRes.data.profileCompleted === false) {
            const acc = cloudRes.data.db.accounts.find(
              (a) => a.accountId === cloudRes.data?.accountId
            );
            const mem = cloudRes.data.db.members.find(
              (m) => m.memberId === cloudRes.data?.memberId
            );
            onDbChange(cloudRes.data.db);
            setGooglePendingContext({
              accountId: cloudRes.data.accountId,
              memberId: cloudRes.data.memberId,
              email: acc?.email || '',
            });
            setFullName(mem?.nome || '');
            setEmail(acc?.email || '');
            setPhone(acc?.telefone || '');
            setStep('complete-google-profile');
            return;
          }
          onAuthenticated(
            cloudRes.data.db,
            cloudRes.data.accountId,
            cloudRes.data.memberId
          );
          return;
        }
      }

      if (
        cloudRes.status === 403 &&
        cloudRes.data?.requiresEmailVerification &&
        cloudRes.data.accountId
      ) {
        setPendingAccountId(cloudRes.data.accountId);
        setPendingMemberId(cloudRes.data.memberId || null);
        if (cloudRes.data.email) {
          setEmail(cloudRes.data.email);
        }
        setSimulatedEmailCode(cloudRes.data.devPreviewCode || '');
        setCodeInput('');
        setResendCooldownSec(60);
        setVerifyError(null);
        setStep('verify-email');
        return;
      }

      if (cloudRes.status !== 0) {
        if (cloudRes.data?.lockedUntilIso) {
          setLockedUntilIso(cloudRes.data.lockedUntilIso);
        }
        setLoginError(cloudRes.error || 'E-mail/CPF ou senha inválidos.');
        return;
      }

      if (APP_CONFIG.dataMode === 'api') {
        setLoginError('Não foi possível conectar ao servidor. Tente novamente.');
        return;
      }

      // Offline fallback apenas para cliente ou atendente quando fora do modo API
      if (onStaffAuthenticated) {
        const staffFallback = loginEquipe(db, identifier, password, ['atendente']);
        if (staffFallback.ok && staffFallback.data) {
          setLockedUntilIso(null);
          onStaffAuthenticated(db, staffFallback.data);
          return;
        }
      }

      const res = loginCliente(db, identifier, password);
      if (!res.ok || !res.data) {
        const targetAcc = findLockedAccount(identifier);
        if (
          targetAcc?.bloqueadoAteIso &&
          new Date(targetAcc.bloqueadoAteIso).getTime() > now.getTime()
        ) {
          setLockedUntilIso(targetAcc.bloqueadoAteIso);
        }
        setLoginError(res.error || 'Não foi possível entrar.');
        return;
      }
      setLockedUntilIso(null);
      onAuthenticated(res.data.db, res.data.accountId, res.data.memberId);
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleGoogleSignIn = async () => {
    if (busy) return;
    setLoginError(null);
    setSocialNotice(null);
    setBusy(true);
    setBusyAction('google');
    try {
      const res = await loginWithGoogleCloud();
      processGoogleCloudResponse(res);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setSocialNotice('Janela do Google fechada antes de concluir o login.');
      } else {
        setLoginError(
          'Não foi possível abrir o login com Google. Verifique se pop-ups estão permitidos.'
        );
      }
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleAppleSignIn = async () => {
    if (busy) return;
    setLoginError(null);
    setSocialNotice(null);

    if (!APP_CONFIG.appleServiceId) {
      setSocialNotice(
        'Login com Apple aguardando credenciais Apple Developer (defina VITE_APPLE_SERVICE_ID e APPLE_CLIENT_ID conforme GUIA_INTEGRACOES_PDV_APPLE.md).'
      );
      return;
    }

    setBusy(true);
    setBusyAction('apple');
    try {
      type AppleAuthGlobal = {
        auth: {
          init: (cfg: {
            clientId: string;
            scope: string;
            redirectURI: string;
            usePopup: boolean;
          }) => void;
          signIn: () => Promise<{
            authorization?: { id_token?: string };
            user?: { name?: { firstName?: string; lastName?: string } };
          }>;
        };
      };

      const win = window as unknown as { AppleID?: AppleAuthGlobal };
      if (!win.AppleID?.auth) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src =
            'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';
          script.async = true;
          script.onload = () => resolve();
          script.onerror = () =>
            reject(new Error('Falha ao carregar SDK Sign in with Apple.'));
          document.head.appendChild(script);
        });
      }

      if (!win.AppleID?.auth) {
        throw new Error('SDK Apple não inicializado.');
      }

      win.AppleID.auth.init({
        clientId: APP_CONFIG.appleServiceId,
        scope: 'name email',
        redirectURI: window.location.origin,
        usePopup: true,
      });

      const appleResult = await win.AppleID.auth.signIn();
      const idToken = appleResult?.authorization?.id_token;
      if (!idToken) {
        throw new Error('Token de identidade Apple não retornado.');
      }

      const first = appleResult.user?.name?.firstName?.trim() || '';
      const last = appleResult.user?.name?.lastName?.trim() || '';
      const fullName = [first, last].filter(Boolean).join(' ') || undefined;

      const res = await loginWithAppleCloud(idToken, fullName);
      processGoogleCloudResponse(res);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir o login com Apple.';
      if (msg.toLowerCase().includes('popup_closed_by_user')) {
        setSocialNotice('Janela da Apple fechada antes de concluir o login.');
      } else {
        setSocialNotice(msg);
      }
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleQuickDemoAccount = async (emailToLogin: string, key: string) => {
    if (busy) return;
    setLoginError(null);
    setBusy(true);
    setBusyAction(key);
    try {
      const cloudRes = await loginClientCloud(emailToLogin, '123456');
      if (
        cloudRes.ok &&
        cloudRes.data?.accountId &&
        cloudRes.data?.memberId &&
        cloudRes.data?.db
      ) {
        onAuthenticated(
          cloudRes.data.db,
          cloudRes.data.accountId,
          cloudRes.data.memberId
        );
        return;
      }
      if (cloudRes.status !== 0) {
        setLoginError(cloudRes.error || 'Conta de demonstração indisponível.');
        return;
      }
      const res = loginCliente(db, emailToLogin, '123456');
      if (res.ok && res.data) {
        onAuthenticated(res.data.db, res.data.accountId, res.data.memberId);
      } else {
        setLoginError(res.error || 'Conta de demonstração indisponível.');
      }
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setRegError(null);

    if (fullName.trim().length < 3) {
      setRegError('Informe seu nome completo.');
      return;
    }
    if (!validarCPF(cpf)) {
      setRegError('CPF inválido. Confira os 11 dígitos.');
      return;
    }
    if (!birthYmd) {
      setRegError('Informe sua data de nascimento no formato DD/MM/AAAA.');
      return;
    }
    if (!ehMaiorDeIdade(birthYmd, now)) {
      setRegError(
        'O cadastro no Clube Senhor Pão é destinado a maiores de 18 anos com CPF válido.'
      );
      return;
    }
    if (normalizeDigits(phone).length < 10) {
      setRegError('Informe um celular válido com DDD.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setRegError('Informe um e-mail válido.');
      return;
    }
    if (regPassword.length < 6) {
      setRegError('A senha deve ter no mínimo 6 caracteres (recomendado 8+).');
      return;
    }
    if (!acceptedTerms) {
      setRegError(
        'Marque o aceite dos Termos de Uso e da Política de Privacidade.'
      );
      return;
    }

    setBusy(true);
    setBusyAction('register');
    try {
      const payload = {
        nome: fullName,
        cpf,
        dataNascimento: birthYmd,
        telefone: phone,
        email,
        senha: regPassword,
        aceitouTermos: acceptedTerms,
        codigoIndicacao: referralCode.trim() || undefined,
      };
      const cloudRes = await registerClientCloud(payload);
      if (cloudRes.ok && cloudRes.data) {
        setPendingAccountId(cloudRes.data.accountId);
        setPendingMemberId(cloudRes.data.memberId);
        setSimulatedEmailCode(cloudRes.data.devPreviewCode || '');
        setCodeInput('');
        setResendCooldownSec(60);
        setVerifyError(null);
        setStep('verify-email');
        return;
      }
      if (cloudRes.status !== 0 || APP_CONFIG.dataMode === 'api') {
        setRegError(cloudRes.error || 'Erro ao criar conta.');
        return;
      }
      const res = cadastrarCliente(db, payload);
      if (!res.ok || !res.data) {
        setRegError(res.error || 'Erro ao criar conta.');
        return;
      }
      onDbChange(res.data.db);
      setPendingAccountId(res.data.accountId);
      setPendingMemberId(res.data.memberId);
      setSimulatedEmailCode(res.data.verificationCode);
      setCodeInput('');
      setResendCooldownSec(60);
      setVerifyError(null);
      setStep('verify-email');
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleCompleteGoogleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googlePendingContext || busy) return;
    setRegError(null);

    if (fullName.trim().length < 3) {
      setRegError('Informe seu nome completo.');
      return;
    }
    if (!validarCPF(cpf)) {
      setRegError('CPF inválido. Confira os 11 dígitos.');
      return;
    }
    if (!birthYmd) {
      setRegError('Informe sua data de nascimento no formato DD/MM/AAAA.');
      return;
    }
    if (!ehMaiorDeIdade(birthYmd, now)) {
      setRegError(
        'O cadastro no Clube Senhor Pão é destinado a maiores de 18 anos com CPF válido.'
      );
      return;
    }
    if (normalizeDigits(phone).length < 10) {
      setRegError('Informe um celular válido com DDD.');
      return;
    }
    if (!acceptedTerms) {
      setRegError(
        'Marque o aceite dos Termos de Uso e da Política de Privacidade.'
      );
      return;
    }

    setBusy(true);
    setBusyAction('complete-google');
    try {
      const res = await completeGoogleProfileCloud({
        nome: fullName.trim(),
        cpf,
        dataNascimento: birthYmd,
        telefone: phone,
        aceitouTermos: acceptedTerms,
        codigoIndicacao: referralCode.trim() || undefined,
      });
      if (!res.ok || !res.data?.db) {
        setRegError(res.error || 'Não foi possível concluir seu cadastro.');
        return;
      }
      onAuthenticated(
        res.data.db,
        res.data.accountId,
        res.data.memberId || googlePendingContext.memberId
      );
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleVerifyEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAccountId || busy) return;
    setVerifyError(null);
    setBusy(true);
    setBusyAction('verify');
    try {
      const cloudRes = await verifyEmailCloud(pendingAccountId, codeInput);
      if (cloudRes.ok && cloudRes.data) {
        onAuthenticated(
          cloudRes.data.db,
          cloudRes.data.accountId || pendingAccountId,
          cloudRes.data.memberId || pendingMemberId || ''
        );
        return;
      }
      if (cloudRes.status !== 0 || APP_CONFIG.dataMode === 'api') {
        setVerifyError(cloudRes.error || 'Código inválido.');
        return;
      }
      const res = verificarEmailConta(db, pendingAccountId, codeInput);
      if (!res.ok || !res.data || !pendingMemberId) {
        setVerifyError(res.error || 'Código inválido.');
        return;
      }
      onAuthenticated(res.data, pendingAccountId, pendingMemberId);
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleResendCode = async () => {
    if (!pendingAccountId || resendCooldownSec > 0 || busy) return;
    setVerifyError(null);
    setBusy(true);
    setBusyAction('resend');
    try {
      const cloudRes = await resendEmailVerificationCloud(pendingAccountId);
      if (cloudRes.ok && cloudRes.data) {
        setSimulatedEmailCode(cloudRes.data.devPreviewCode || '');
        setCodeInput('');
        setResendCooldownSec(60);
        return;
      }
      if (cloudRes.status !== 0 || APP_CONFIG.dataMode === 'api') {
        setVerifyError(cloudRes.error || 'Não foi possível reenviar o código.');
        return;
      }
      const res = reenviarCodigoEmail(db, pendingAccountId);
      if (res.ok && res.data) {
        onDbChange(res.data.db);
        setSimulatedEmailCode(res.data.verificationCode);
        setCodeInput('');
        setResendCooldownSec(60);
      }
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleChangePendingEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAccountId || busy) return;
    setVerifyError(null);
    setBusy(true);
    setBusyAction('change-email');
    try {
      const cloudRes = await changePendingEmailCloud(pendingAccountId, newEmailDraft);
      if (cloudRes.ok && cloudRes.data) {
        setEmail(cloudRes.data.email);
        setSimulatedEmailCode(cloudRes.data.devPreviewCode || '');
        setCodeInput('');
        setChangingEmail(false);
        setResendCooldownSec(60);
        return;
      }
      if (cloudRes.status !== 0 || APP_CONFIG.dataMode === 'api') {
        setVerifyError(cloudRes.error || 'Não foi possível trocar o e-mail.');
        return;
      }
      const res = alterarEmailVerificacao(db, pendingAccountId, newEmailDraft);
      if (!res.ok || !res.data) {
        setVerifyError(res.error || 'Não foi possível trocar o e-mail.');
        return;
      }
      onDbChange(res.data.db);
      setEmail(newEmailDraft.trim().toLowerCase());
      setSimulatedEmailCode(res.data.verificationCode);
      setCodeInput('');
      setChangingEmail(false);
      setResendCooldownSec(60);
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleForgotRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setForgotError(null);
    setBusy(true);
    setBusyAction('forgot');
    try {
      const cloudRes = await requestPasswordResetCloud(forgotIdentifier);
      if (cloudRes.ok && cloudRes.data) {
        setForgotEmailFound(cloudRes.data.maskedEmail);
        setForgotDevPreviewCode(cloudRes.data.devPreviewCode || '');
        setResetCodeInput('');
        setStep('forgot-sent');
        return;
      }
      if (cloudRes.status !== 0 || APP_CONFIG.dataMode === 'api') {
        setForgotError(cloudRes.error || 'Não foi possível enviar o código.');
        return;
      }
      const res = solicitarRecuperacaoSenha(db, forgotIdentifier);
      if (!res.ok || !res.data) {
        setForgotError(res.error || 'Conta não encontrada.');
        return;
      }
      setForgotEmailFound(res.data.emailDestino);
      setForgotDevPreviewCode('');
      setResetCodeInput('');
      setStep('forgot-sent');
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setForgotError(null);
    if (newResetPassword.length < 6) {
      setForgotError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setForgotError('A confirmação de senha não confere.');
      return;
    }
    setBusy(true);
    setBusyAction('reset');
    try {
      const cloudRes = await confirmPasswordResetCloud({
        identifier: forgotIdentifier,
        code: resetCodeInput,
        newPassword: newResetPassword,
      });
      if (cloudRes.ok && cloudRes.data) {
        setIdentifier(cloudRes.data.email || forgotIdentifier);
        setPassword('');
        setLockedUntilIso(null);
        setResetSuccessMsg('Nova senha criada com sucesso! Faça login abaixo.');
        setStep('login');
        return;
      }
      if (cloudRes.status !== 0 || APP_CONFIG.dataMode === 'api') {
        setForgotError(cloudRes.error || 'Código inválido ou expirado.');
        return;
      }
      const res = recuperarSenhaSimulada(db, forgotIdentifier, newResetPassword);
      if (!res.ok || !res.data) {
        setForgotError(res.error || 'Não foi possível redefinir a senha.');
        return;
      }
      onDbChange(res.data);
      setIdentifier(forgotEmailFound || forgotIdentifier);
      setPassword('');
      setLockedUntilIso(null);
      setResetSuccessMsg('Nova senha criada com sucesso! Faça login abaixo.');
      setStep('login');
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  };

  const isCurrentlyLocked =
    lockedUntilIso && new Date(lockedUntilIso).getTime() > now.getTime();
  const isPrimaryTab = step === 'login' || step === 'register';

  const inputBaseClass =
    'w-full h-12 rounded-xl bg-white border border-[#ECCD99] text-[14px] font-medium text-[#3F120C] placeholder:text-[#9E7964] focus:outline-none focus:border-[#D80607] focus:ring-3 focus:ring-[#D80607]/15 transition-all';

  return (
    <div className="relative z-10 min-h-screen w-full bg-transparent text-[#3F120C] pt-safe pb-safe flex flex-col items-center justify-center lg:px-8 lg:py-10">
      <div className="w-full max-w-[460px] lg:max-w-[980px] min-h-screen lg:min-h-[680px] bg-[#FFFBF5]/96 backdrop-blur-xs lg:rounded-[32px] lg:border lg:border-[#ECCD99] lg:shadow-[0_24px_64px_rgba(181,4,4,0.14)] grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* ================= DESKTOP BRAND SHOWCASE (LEFT) ================= */}
        <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between p-9 bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white relative overflow-hidden border-r-[3px] border-[#FFD100]">
          {/* Marca d'água sutil de chapéu de chef */}
          <svg
            aria-hidden="true"
            viewBox="0 0 200 180"
            className="pointer-events-none select-none absolute -left-8 -top-6 w-56 h-52 text-black/10"
            fill="none"
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M52 108V82c-22-4-34-24-28-44 6-18 26-26 44-18 8-14 26-20 42-14 14 5 22 18 22 30 20-2 36 14 34 34-2 16-14 28-30 30v12" />
            <path d="M46 112c20-6 88-6 108 0" />
            <path d="M40 132c16 14 38 14 58 2 20 12 42 12 58-2-10 22-36 28-58 14-22 14-48 8-58-14z" />
          </svg>
          {/* Ramo de trigo sutil no rodapé direito sem imagem pesada */}
          <svg
            aria-hidden="true"
            viewBox="0 0 120 180"
            fill="currentColor"
            className="pointer-events-none select-none absolute -right-2 bottom-2 w-36 h-48 text-[#FFD100]/18"
          >
            <path d="M62 170 C48 125 46 76 62 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
            <ellipse cx="42" cy="142" rx="10" ry="20" transform="rotate(-35 42 142)" />
            <ellipse cx="70" cy="136" rx="10" ry="18" transform="rotate(24 70 136)" />
            <ellipse cx="38" cy="108" rx="10" ry="19" transform="rotate(-32 38 108)" />
            <ellipse cx="66" cy="102" rx="9" ry="18" transform="rotate(22 66 102)" />
            <ellipse cx="40" cy="74" rx="9" ry="17" transform="rotate(-26 40 74)" />
            <ellipse cx="64" cy="70" rx="8" ry="16" transform="rotate(20 64 70)" />
            <ellipse cx="52" cy="42" rx="7" ry="14" transform="rotate(-10 52 42)" />
          </svg>

          <div className="relative z-10">
            <div className="flex items-center gap-3">
              <img
                src={SENHOR_PAO_LOGO_URL}
                alt="Senhor Pão — Panificadora e Confeitaria"
                className="h-16 w-auto object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.28)]"
              />
            </div>

            <div className="mt-7">
              <p className="font-script text-2xl text-[#FFD100] leading-tight">
                Sempre uma delícia para você!
              </p>
              <h2 className="mt-2 font-display text-[29px] font-extrabold leading-[1.15] tracking-[-0.03em] text-white">
                Pão quentinho todo dia. Desconto garantido no caixa.
              </h2>
              <p className="mt-3 text-[13.5px] leading-relaxed text-[#FFF4CC]">
                Acompanhe seus pontos, desbloqueie cupons progressivos e mostre
                seu código direto no balcão da Senhor Pão.
              </p>
            </div>

            <ul className="mt-7 space-y-3.5">
              <li className="flex items-start gap-3.5">
                <span className="mt-0.5 w-9 h-9 rounded-xl bg-white/15 border border-[#FFD100]/40 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-[#FFD100]" />
                </span>
                <div>
                  <p className="text-[13.5px] font-bold text-white leading-snug">
                    {formatBRL(db.programRules.reaisPorPonto)} = 1 ponto no clube
                  </p>
                  <p className="text-[12px] text-[#FFF4CC] mt-0.5">
                    Pontos válidos por {db.programRules.validadeMeses} meses nas
                    suas compras na loja.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3.5">
                <span className="mt-0.5 w-9 h-9 rounded-xl bg-white/15 border border-[#FFD100]/40 flex items-center justify-center shrink-0">
                  <TicketPercent className="w-4 h-4 text-[#FFD100]" />
                </span>
                <div>
                  <p className="text-[13.5px] font-bold text-white leading-snug">
                    Cupons de 2% até {db.programRules.resgateTetoPercentual}% OFF
                  </p>
                  <p className="text-[12px] text-[#FFF4CC] mt-0.5">
                    Troque a partir de {db.programRules.resgateMinimoPontos}{' '}
                    pontos por descontos imediatos.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3.5">
                <span className="mt-0.5 w-9 h-9 rounded-xl bg-white/15 border border-[#FFD100]/40 flex items-center justify-center shrink-0">
                  <Barcode className="w-4 h-4 text-[#FFD100]" />
                </span>
                <div>
                  <p className="text-[13.5px] font-bold text-white leading-snug">
                    Identificação rápida no PDV
                  </p>
                  <p className="text-[12px] text-[#FFF4CC] mt-0.5">
                    Código de barras pronto para escanear no balcão, até sem
                    internet.
                  </p>
                </div>
              </li>
            </ul>
          </div>

          <div className="relative z-10 pt-6 border-t border-white/20 flex items-center gap-2.5 text-[12px] text-[#FFF4CC]">
            <MapPin className="w-4 h-4 shrink-0 text-[#FFD100]" />
            <span>
              {db.store.endereco.split('—')[0].trim()} · {db.store.horario}
            </span>
          </div>
        </aside>

        {/* ================= AUTH INTERACTIVE PANEL (RIGHT / FULL MOBILE) ================= */}
        <main className="lg:col-span-7 flex flex-col justify-center">
          {/* Mobile Logo Red Bakery Hero Banner */}
          <div className="lg:hidden relative w-full bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white overflow-hidden">
            <svg
              aria-hidden="true"
              viewBox="0 0 200 180"
              className="pointer-events-none select-none absolute -right-4 -top-4 w-44 h-40 text-black/10"
              fill="none"
              stroke="currentColor"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M52 108V82c-22-4-34-24-28-44 6-18 26-26 44-18 8-14 26-20 42-14 14 5 22 18 22 30 20-2 36 14 34 34-2 16-14 28-30 30v12" />
              <path d="M46 112c20-6 88-6 108 0" />
              <path d="M40 132c16 14 38 14 58 2 20 12 42 12 58-2-10 22-36 28-58 14-22 14-48 8-58-14z" />
            </svg>

            <div className="relative z-10 px-6 pt-5 pb-7 flex flex-col items-start">
              <img
                src={SENHOR_PAO_LOGO_URL}
                alt="Senhor Pão — Panificadora e Confeitaria"
                className="h-14 w-auto object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.25)]"
              />
              <p className="mt-1.5 font-script text-xl text-[#FFD100]">
                Sempre uma delícia para você!
              </p>
            </div>

            <svg
              aria-hidden="true"
              viewBox="0 0 1440 80"
              preserveAspectRatio="none"
              className="relative z-10 w-full h-7 block -mt-3"
            >
              <path
                d="M0,14 C320,76 780,0 1140,46 C1285,66 1385,54 1440,42 L1440,80 L0,80 Z"
                fill="#FFD100"
              />
              <path
                d="M0,30 C340,84 790,12 1160,56 C1295,72 1388,64 1440,54 L1440,80 L0,80 Z"
                fill="#FFFBF5"
              />
            </svg>
          </div>

          <div className="px-6 py-6 sm:px-8 lg:px-11 lg:py-9 flex-1 flex flex-col justify-center">
            {/* Segmented Switcher */}
            {isPrimaryTab && (
              <div className="flex flex-col items-stretch">
                {/* Segmented Tab Control: Entrar | Criar conta */}
                <div
                  role="tablist"
                  aria-label="Modo de acesso"
                  className="w-full p-1.5 rounded-full bg-[#FBF0E0] border border-[#ECCD99] grid grid-cols-2 gap-1"
                >
                {(
                  [
                    { id: 'login', label: 'Entrar' },
                    { id: 'register', label: 'Criar conta' },
                  ] as const
                ).map((tab) => {
                  const isActive = step === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setLoginError(null);
                        setRegError(null);
                        setStep(tab.id);
                      }}
                      className={`relative h-10 rounded-full text-[13.5px] font-bold transition-colors whitespace-nowrap flex items-center justify-center cursor-pointer ${
                        isActive
                          ? 'text-white'
                          : 'text-[#4E160F] hover:text-[#D80607]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="auth-mode-indicator"
                          transition={{
                            type: 'spring',
                            stiffness: 380,
                            damping: 32,
                          }}
                          className="absolute inset-0 rounded-full bg-gradient-to-b from-[#EC0908] to-[#B50404] border border-[#B50404] shadow-[0_6px_14px_rgba(216,6,7,0.26)]"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Animated Step Body */}
          <div className="mt-6 flex-1 flex flex-col justify-center">
            <AnimatePresence mode="wait" initial={false}>
              {/* ================= 1. LOGIN ================= */}
              {step === 'login' && (
                <motion.div
                  key="step-login"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={STEP_TRANSITION}
                  className="flex flex-col"
                >
                  <div>
                    <h1 className="font-display text-[25px] sm:text-[27px] font-bold tracking-[-0.025em] text-[#181715] leading-tight">
                      Bem-vindo de volta
                    </h1>
                    <p className="mt-1.5 text-[13.5px] text-[#6E655E]">
                      Acesse com seu e-mail ou CPF para consultar seus pontos e
                      cupons.
                    </p>
                  </div>

                  {resetSuccessMsg && (
                    <div
                      role="status"
                      className="mt-4 p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[12.5px] font-semibold text-[#047857] flex items-center gap-2.5"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{resetSuccessMsg}</span>
                    </div>
                  )}

                  {isCurrentlyLocked && lockedUntilIso && (
                    <div
                      role="alert"
                      className="mt-4 p-3.5 rounded-xl bg-[#FFF7DB] border border-[#FFE082] text-xs text-[#9A5B00] space-y-1"
                    >
                      <p className="font-bold flex items-center gap-1.5">
                        <Clock className="w-4 h-4 shrink-0" />
                        Acesso bloqueado temporariamente
                      </p>
                      <p>
                        Após {db.programRules.maxTentativasLogin} tentativas
                        incorretas, aguarde{' '}
                        <UiCountdown
                          targetIso={lockedUntilIso}
                          nowOverrideIso={db.appConfig.simulatedNowIso}
                          onExpire={() => setLockedUntilIso(null)}
                        />{' '}
                        ou redefina sua senha.
                      </p>
                    </div>
                  )}

                  {loginError && !isCurrentlyLocked && (
                    <div
                      role="alert"
                      className="mt-4 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] font-semibold text-[#B91C1C]"
                    >
                      {loginError}
                    </div>
                  )}

                  <form
                    onSubmit={handleLoginSubmit}
                    className="mt-5 flex flex-col gap-4"
                    noValidate
                  >
                    <div>
                      <label
                        htmlFor="auth-identifier"
                        className="block text-[12.5px] font-semibold text-[#292524] mb-1.5"
                      >
                        E-mail ou CPF
                      </label>
                      <div className="relative">
                        <User
                          aria-hidden="true"
                          className="w-4 h-4 text-[#9C948B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          id="auth-identifier"
                          type="text"
                          autoComplete="username"
                          value={identifier}
                          onChange={(e) => {
                            setIdentifier(e.target.value);
                            if (loginError) setLoginError(null);
                          }}
                          placeholder="seu@email.com ou CPF"
                          className={`${inputBaseClass} pl-10 pr-4`}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="auth-password"
                          className="text-[12.5px] font-semibold text-[#292524]"
                        >
                          Senha
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotIdentifier(identifier);
                            setForgotError(null);
                            setStep('forgot-request');
                          }}
                          className="text-[12px] font-semibold text-[#D80607] hover:text-[#9E0303] transition-colors cursor-pointer"
                        >
                          Esqueceu a senha?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock
                          aria-hidden="true"
                          className="w-4 h-4 text-[#9C948B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (loginError) setLoginError(null);
                          }}
                          placeholder="Sua senha de acesso"
                          className={`${inputBaseClass} pl-10 pr-12`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? 'Ocultar senha' : 'Mostrar senha'
                          }
                          className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg text-[#78716C] hover:text-[#181715] flex items-center justify-center"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy || Boolean(isCurrentlyLocked)}
                      className="mt-1 w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 disabled:opacity-55 active:scale-[0.99] text-white text-[14.5px] font-bold flex items-center justify-center gap-2 shadow-[0_8px_22px_rgba(216,6,7,0.26),inset_0_1px_1px_rgba(255,228,160,0.35)] transition-all"
                    >
                      {busy && busyAction === 'login' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Entrando no clube...</span>
                        </>
                      ) : (
                        <>
                          <span>Entrar</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>

                  {/* Social Login Cards */}
                  <div className="relative flex items-center justify-center my-5">
                    <div className="w-full border-t border-[#ECCD99]" />
                    <span className="absolute bg-[#FFFBF5] px-3 text-[11.5px] font-medium text-[#7A4F38] whitespace-nowrap">
                      ou continue com
                    </span>
                  </div>

                  <div
                    className={`grid gap-3 ${
                      Capacitor.getPlatform() === 'android'
                        ? 'grid-cols-1'
                        : 'grid-cols-2'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleGoogleSignIn()}
                      className="h-12 px-3.5 rounded-xl bg-white hover:bg-[#FDF5EA] border border-[#ECCD99] hover:border-[#D80607]/45 active:scale-[0.985] disabled:opacity-60 flex items-center justify-center gap-2.5 text-[13.5px] font-semibold text-[#3F120C] shadow-[0_2px_6px_rgba(181,4,4,0.04)] transition-all whitespace-nowrap"
                    >
                      {busy && busyAction === 'google' ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#D80607]" />
                      ) : (
                        <GoogleIcon />
                      )}
                      <span>
                        {Capacitor.getPlatform() === 'android'
                          ? 'Continuar com Google'
                          : 'Google'}
                      </span>
                    </button>

                    {Capacitor.getPlatform() !== 'android' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAppleSignIn()}
                        className="h-12 px-3.5 rounded-xl bg-white hover:bg-[#FDF5EA] border border-[#ECCD99] hover:border-[#D80607]/45 active:scale-[0.985] disabled:opacity-60 flex items-center justify-center gap-2.5 text-[13.5px] font-semibold text-[#3F120C] shadow-[0_2px_6px_rgba(181,4,4,0.04)] transition-all whitespace-nowrap"
                      >
                        {busy && busyAction === 'apple' ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#D80607]" />
                        ) : (
                          <AppleIcon />
                        )}
                        <span>Apple</span>
                      </button>
                    )}
                  </div>

                  {socialNotice && (
                    <div
                      role="status"
                      className="mt-3 px-3.5 py-2.5 rounded-xl bg-[#FFF4CC] border border-[#EBC04D] text-[12px] font-medium text-[#7A0404] flex items-center justify-between gap-2"
                    >
                      <span>{socialNotice}</span>
                      <button
                        type="button"
                        onClick={() => setSocialNotice(null)}
                        aria-label="Fechar aviso"
                        className="text-[11px] font-bold text-[#D80607] hover:underline shrink-0"
                      >
                        OK
                      </button>
                    </div>
                  )}

                  {onOpenBiometricGate && (
                    <button
                      type="button"
                      onClick={onOpenBiometricGate}
                      className="mt-3 w-full h-11 rounded-full bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[13px] font-semibold text-[#9E0303] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Fingerprint className="w-4 h-4 text-[#D80607]" />
                      <span>Entrar rápido com biometria</span>
                    </button>
                  )}

                  {/* Quick Demo Access (hidden automatically in production builds) */}
                  {APP_CONFIG.showDemoHelpers && (
                    <div className="mt-5 pt-4 border-t border-[#ECCD99]">
                      <p className="text-[11px] font-medium text-[#7A4F38] text-center mb-2.5">
                        Contas de demonstração para teste rápido
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleQuickDemoAccount(
                              'julyana.nunes@exemplo.com.br',
                              'demo-julyana'
                            )
                          }
                          className="min-h-[52px] px-3.5 py-2 rounded-2xl bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-left flex items-center justify-between gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                              JN
                            </span>
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-bold text-[#3F120C] truncate">
                                Julyana Nunes
                              </p>
                              <p className="text-[11px] font-medium text-[#7A4F38] truncate">
                                Conta ativa · 175 pts
                              </p>
                            </div>
                          </div>
                          {busy && busyAction === 'demo-julyana' ? (
                            <Loader2 className="w-4 h-4 text-[#D80607] animate-spin shrink-0" />
                          ) : (
                            <ArrowRight className="w-4 h-4 text-[#D80607] shrink-0" />
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleQuickDemoAccount(
                              'carlos.mendes@exemplo.com.br',
                              'demo-carlos'
                            )
                          }
                          className="min-h-[52px] px-3.5 py-2 rounded-2xl bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-left flex items-center justify-between gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-full bg-[#F7E4CA] text-[#4E160F] text-[11px] font-bold flex items-center justify-center shrink-0">
                              CM
                            </span>
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-bold text-[#3F120C] truncate">
                                Carlos Mendes
                              </p>
                              <p className="text-[11px] font-medium text-[#7A4F38] truncate">
                                Conta nova · 0 pts
                              </p>
                            </div>
                          </div>
                          {busy && busyAction === 'demo-carlos' ? (
                            <Loader2 className="w-4 h-4 text-[#D80607] animate-spin shrink-0" />
                          ) : (
                            <ArrowRight className="w-4 h-4 text-[#B50404] shrink-0" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}

              {/* ================= 2. CADASTRO ================= */}
              {step === 'register' && (
                <motion.div
                  key="step-register"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={STEP_TRANSITION}
                  className="flex flex-col"
                >
                  <div>
                    <h1 className="font-display text-[24px] sm:text-[26px] font-bold tracking-[-0.025em] text-[#181715] leading-tight">
                      Criar sua conta
                    </h1>
                    <p className="mt-1 text-[13px] text-[#6E655E]">
                      Cadastre-se em menos de 1 minuto para acumular pontos na
                      Senhor Pão.
                    </p>
                  </div>

                  {regError && (
                    <div
                      role="alert"
                      className="mt-3.5 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] font-semibold text-[#B91C1C]"
                    >
                      {regError}
                    </div>
                  )}

                  <form
                    onSubmit={handleRegisterSubmit}
                    className="mt-4 flex flex-col gap-3"
                    noValidate
                  >
                    <div>
                      <label
                        htmlFor="reg-fullname"
                        className="block text-[12px] font-semibold text-[#292524] mb-1"
                      >
                        Nome completo
                      </label>
                      <input
                        id="reg-fullname"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          if (regError) setRegError(null);
                        }}
                        placeholder="Como podemos te chamar?"
                        className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ECCD99] text-[13.5px] font-medium text-[#3F120C] placeholder:text-[#A8A097] focus:outline-none focus:border-[#D80607] focus:ring-3 focus:ring-[#D80607]/15 transition-all"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="reg-cpf"
                          className="block text-[12px] font-semibold text-[#4E160F] mb-1"
                        >
                          CPF
                        </label>
                        <div className="relative">
                          <input
                            id="reg-cpf"
                            type="text"
                            inputMode="numeric"
                            value={cpf}
                            onChange={(e) => {
                              setCpf(formatCpfInput(e.target.value));
                              if (regError) setRegError(null);
                            }}
                            placeholder="000.000.000-00"
                            className="w-full h-11 pl-3.5 pr-9 rounded-xl bg-white border border-[#ECCD99] text-[13.5px] font-medium text-[#3F120C] placeholder:text-[#A8A097] focus:outline-none focus:border-[#D80607] focus:ring-3 focus:ring-[#D80607]/15 transition-all"
                          />
                          {isCpfValid && (
                            <CheckCircle2
                              aria-label="CPF válido"
                              className="w-4 h-4 text-[#10B981] absolute right-3 top-1/2 -translate-y-1/2"
                            />
                          )}
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="reg-birth"
                          className="block text-[12px] font-semibold text-[#4E160F] mb-1"
                        >
                          Data de nascimento
                        </label>
                        <input
                          id="reg-birth"
                          type="text"
                          inputMode="numeric"
                          value={birthDateMasked}
                          onChange={(e) => {
                            setBirthDateMasked(formatBirthMask(e.target.value));
                            if (regError) setRegError(null);
                          }}
                          placeholder="DD/MM/AAAA"
                          className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ECCD99] text-[13.5px] font-medium text-[#3F120C] placeholder:text-[#A8A097] focus:outline-none focus:border-[#D80607] focus:ring-3 focus:ring-[#D80607]/15 transition-all"
                        />
                      </div>
                    </div>

                    {isMinorWarning && (
                      <div className="p-3 rounded-xl bg-[#FFF7DB] border border-[#FFE082] text-[12px] text-[#9A5B00] flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          O cadastro no Clube Senhor Pão é exclusivo para{' '}
                          <strong>maiores de 18 anos</strong> com CPF válido.
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="reg-phone"
                          className="block text-[12px] font-semibold text-[#4E160F] mb-1"
                        >
                          Celular / WhatsApp
                        </label>
                        <input
                          id="reg-phone"
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel"
                          value={phone}
                          onChange={(e) => {
                            setPhone(formatPhoneBR(e.target.value));
                            if (regError) setRegError(null);
                          }}
                          placeholder="(00) 00000-0000"
                          className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ECCD99] text-[13.5px] font-medium text-[#3F120C] placeholder:text-[#A8A097] focus:outline-none focus:border-[#D80607] focus:ring-3 focus:ring-[#D80607]/15 transition-all"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="reg-email"
                          className="block text-[12px] font-semibold text-[#4E160F] mb-1"
                        >
                          E-mail
                        </label>
                        <input
                          id="reg-email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (regError) setRegError(null);
                          }}
                          placeholder="seu.email@exemplo.com"
                          className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ECCD99] text-[13.5px] font-medium text-[#3F120C] placeholder:text-[#A8A097] focus:outline-none focus:border-[#D80607] focus:ring-3 focus:ring-[#D80607]/15 transition-all"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="reg-password"
                          className="block text-[12px] font-semibold text-[#4E160F] mb-1"
                        >
                          Senha
                        </label>
                        <div className="relative">
                          <input
                            id="reg-password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={regPassword}
                            onChange={(e) => {
                              setRegPassword(e.target.value);
                              if (regError) setRegError(null);
                            }}
                            placeholder="Mínimo 6 caracteres"
                            className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-white border border-[#ECCD99] text-[13.5px] font-medium text-[#3F120C] placeholder:text-[#A8A097] focus:outline-none focus:border-[#D80607] focus:ring-3 focus:ring-[#D80607]/15 transition-all"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                              showPassword ? 'Ocultar senha' : 'Mostrar senha'
                            }
                            className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-[#78716C] hover:text-[#181715] flex items-center justify-center"
                          >
                            {showPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>

                        {/* 3-segment strength bar */}
                        <div className="flex items-center gap-2 mt-1.5">
                          <div className="flex-1 grid grid-cols-3 gap-1">
                            {[1, 2, 3].map((idx) => (
                              <span
                                key={idx}
                                className={`h-1 rounded-full transition-colors ${
                                  passwordStrength.level >= idx
                                    ? passwordStrength.level === 3
                                      ? 'bg-[#10B981]'
                                      : passwordStrength.level === 2
                                      ? 'bg-[#FFD100]'
                                      : 'bg-[#D80607]'
                                    : 'bg-[#EBD3AE]'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[10.5px] font-semibold text-[#7A4F38] shrink-0">
                            {passwordStrength.label}
                          </span>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="reg-referral"
                          className="block text-[12px] font-semibold text-[#4E160F] mb-1"
                        >
                          Código de indicação{' '}
                          <span className="font-normal text-[#8C837A]">
                            (opcional)
                          </span>
                        </label>
                        <input
                          id="reg-referral"
                          type="text"
                          value={referralCode}
                          onChange={(e) =>
                            setReferralCode(e.target.value.toUpperCase())
                          }
                          placeholder="Ex.: JULYANA10"
                          className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ECCD99] text-[13.5px] font-mono uppercase font-bold text-[#3F120C] placeholder:font-sans placeholder:font-normal placeholder:text-[#A8A097] focus:outline-none focus:border-[#D80607] focus:ring-3 focus:ring-[#D80607]/15 transition-all"
                        />
                      </div>
                    </div>

                    {/* Legal terms acceptance */}
                    <label className="mt-1 flex items-start gap-2.5 text-[12px] text-[#5A2918] cursor-pointer leading-snug">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#D80607] shrink-0 rounded"
                      />
                      <span>
                        Li e aceito os{' '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            onOpenLegalRoute('termos');
                          }}
                          className="font-semibold text-[#D80607] hover:underline"
                        >
                          Termos de Uso
                        </button>
                        , a{' '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            onOpenLegalRoute('privacidade');
                          }}
                          className="font-semibold text-[#D80607] hover:underline"
                        >
                          Política de Privacidade
                        </button>{' '}
                        e o{' '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            onOpenLegalRoute('regulamento');
                          }}
                          className="font-semibold text-[#D80607] hover:underline"
                        >
                          Regulamento (v{db.programRules.versaoTermosAtual})
                        </button>
                        .
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={busy || isMinorWarning}
                      className="mt-2 w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 disabled:opacity-55 active:scale-[0.99] text-white text-[14.5px] font-bold flex items-center justify-center gap-2 shadow-[0_8px_22px_rgba(216,6,7,0.26),inset_0_1px_1px_rgba(255,228,160,0.35)] transition-all"
                    >
                      {busy && busyAction === 'register' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Criando sua conta...</span>
                        </>
                      ) : (
                        <>
                          <span>Criar minha conta</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>
                </motion.div>
              )}

              {/* ================= 3. CONFIRME SEU E-MAIL (6 dígitos) ================= */}
              {step === 'verify-email' && (
                <motion.div
                  key="step-verify"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={STEP_TRANSITION}
                  className="flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setStep('register')}
                    className="self-start -ml-2 px-2.5 h-10 rounded-xl text-[13px] font-semibold text-[#5A2918] hover:bg-[#FDF2E2] hover:text-[#7A0404] flex items-center gap-1.5 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Voltar ao cadastro</span>
                  </button>

                  <div className="mt-4 flex flex-col items-center text-center">
                    <div className="w-14 h-14 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center">
                      <MailCheck className="w-7 h-7" />
                    </div>
                    <h1 className="mt-4 font-display text-[24px] font-extrabold text-[#7A0404]">
                      Confirme seu e-mail
                    </h1>
                    <p className="mt-1.5 text-[13px] text-[#5A2918] max-w-sm leading-relaxed">
                      Enviamos um código de 6 dígitos para{' '}
                      <strong className="text-[#3F120C]">{email}</strong>.
                    </p>

                    {simulatedEmailCode && (
                      <div className="mt-3.5 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FFF4CC] border border-[#EBC04D] text-[12px] text-[#8C5800]">
                        <span>
                          Código de demonstração:{' '}
                          <strong className="font-mono tracking-wider">
                            {simulatedEmailCode}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setCodeInput(simulatedEmailCode)}
                          className="font-bold underline hover:text-[#7A0404]"
                        >
                          Preencher
                        </button>
                      </div>
                    )}
                  </div>

                  {verifyError && (
                    <div
                      role="alert"
                      className="mt-4 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#B91C1C]"
                    >
                      {verifyError}
                    </div>
                  )}

                  {!changingEmail ? (
                    <form
                      onSubmit={handleVerifyEmailSubmit}
                      className="mt-6 space-y-5"
                    >
                      <div>
                        <label
                          htmlFor="verify-code"
                          className="block text-[12px] font-semibold text-[#4E160F] mb-2.5 text-center"
                        >
                          Digite o código de 6 dígitos
                        </label>

                        {/* Segmented 6-digit visual OTP backed by accessible input */}
                        <div
                          className="relative max-w-[320px] mx-auto"
                          onClick={() => otpInputRef.current?.focus()}
                        >
                          <input
                            ref={otpInputRef}
                            id="verify-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            value={codeInput}
                            onChange={(e) =>
                              setCodeInput(
                                normalizeDigits(e.target.value).slice(0, 6)
                              )
                            }
                            aria-label="Código de confirmação de 6 dígitos"
                            className="absolute inset-0 w-full h-full opacity-0 cursor-text z-10"
                          />
                          <div className="grid grid-cols-6 gap-2">
                            {Array.from({ length: 6 }).map((_, idx) => {
                              const digit = codeInput[idx] || '';
                              const isCurrent =
                                idx === Math.min(codeInput.length, 5);
                              return (
                                <div
                                  key={idx}
                                  className={`h-13 rounded-xl border-2 flex items-center justify-center font-mono text-[22px] font-bold transition-all ${
                                    digit
                                      ? 'border-[#D80607] bg-[#FDF2E2] text-[#3F120C]'
                                      : isCurrent
                                      ? 'border-[#D80607]/55 bg-white text-[#3F120C]'
                                      : 'border-[#ECCD99] bg-white text-[#A8A097]'
                                  }`}
                                >
                                  {digit || '·'}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={codeInput.length !== 6 || busy}
                        className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 disabled:opacity-50 text-white text-[14.5px] font-bold flex items-center justify-center gap-2 shadow-[0_8px_22px_rgba(216,6,7,0.26)] transition-all"
                      >
                        {busy && busyAction === 'verify' ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Validando código...</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4" />
                            <span>Confirmar e entrar no clube</span>
                          </>
                        )}
                      </button>

                      <div className="pt-1 flex flex-col items-center gap-2 text-xs">
                        <button
                          type="button"
                          disabled={resendCooldownSec > 0}
                          onClick={handleResendCode}
                          className="font-semibold text-[#D80607] disabled:text-[#A8A29E] py-1"
                        >
                          {resendCooldownSec > 0
                            ? `Reenviar código em ${resendCooldownSec}s`
                            : 'Reenviar código de confirmação'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setNewEmailDraft(email);
                            setChangingEmail(true);
                          }}
                          className="font-medium text-[#5A2918] hover:text-[#3F120C] underline py-1"
                        >
                          Digitou errado? Trocar endereço de e-mail
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form
                      onSubmit={handleChangePendingEmail}
                      className="mt-6 space-y-3.5"
                    >
                      <div>
                        <label
                          htmlFor="change-pending-email"
                          className="block text-[12px] font-semibold text-[#4E160F] mb-1.5"
                        >
                          Novo endereço de e-mail
                        </label>
                        <input
                          id="change-pending-email"
                          type="email"
                          value={newEmailDraft}
                          onChange={(e) => setNewEmailDraft(e.target.value)}
                          placeholder="novo.email@exemplo.com"
                          className={`${inputBaseClass} px-3.5`}
                        />
                      </div>
                      <div className="flex gap-2.5">
                        <button
                          type="button"
                          onClick={() => setChangingEmail(false)}
                          className="flex-1 h-11 rounded-full border border-[#ECCD99] bg-[#FDF2E2] text-[13px] font-semibold text-[#4E160F] hover:bg-[#FFF4CC]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="flex-1 h-11 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] text-white text-[13px] font-bold cursor-pointer"
                        >
                          Salvar e reenviar
                        </button>
                      </div>
                    </form>
                  )}
                </motion.div>
              )}

              {/* ================= 4. ESQUECI MINHA SENHA (SOLICITAR) ================= */}
              {step === 'forgot-request' && (
                <motion.div
                  key="step-forgot-req"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={STEP_TRANSITION}
                  className="flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setStep('login')}
                    className="self-start -ml-2 px-2.5 h-10 rounded-xl text-[13px] font-semibold text-[#5A2918] hover:bg-[#FDF2E2] hover:text-[#7A0404] flex items-center gap-1.5 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Voltar para entrar</span>
                  </button>

                  <div className="mt-4 flex flex-col items-center text-center">
                    <div className="w-14 h-14 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center">
                      <KeyRound className="w-7 h-7" />
                    </div>
                    <h1 className="mt-4 font-display text-[24px] font-extrabold text-[#7A0404]">
                      Recuperar acesso
                    </h1>
                    <p className="mt-1.5 text-[13px] text-[#5A2918] max-w-sm">
                      Informe seu e-mail ou CPF cadastrado para enviarmos o link
                      de redefinição de senha.
                    </p>
                  </div>

                  {forgotError && (
                    <div
                      role="alert"
                      className="mt-4 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#B91C1C]"
                    >
                      {forgotError}
                    </div>
                  )}

                  <form
                    onSubmit={handleForgotRequestSubmit}
                    className="mt-6 space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="forgot-identifier"
                        className="block text-[12.5px] font-semibold text-[#4E160F] mb-1.5"
                      >
                        E-mail ou CPF
                      </label>
                      <input
                        id="forgot-identifier"
                        type="text"
                        value={forgotIdentifier}
                        onChange={(e) => {
                          setForgotIdentifier(e.target.value);
                          if (forgotError) setForgotError(null);
                        }}
                        placeholder="seu.email@exemplo.com ou CPF"
                        className={`${inputBaseClass} px-3.5`}
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-[14.5px] font-bold shadow-[0_8px_22px_rgba(216,6,7,0.26)] transition-all"
                    >
                      Enviar instruções
                    </button>
                  </form>
                </motion.div>
              )}

              {/* ================= 5. INSTRUÇÕES ENVIADAS ================= */}
              {step === 'forgot-sent' && (
                <motion.div
                  key="step-forgot-sent"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={STEP_TRANSITION}
                  className="flex flex-col items-center text-center py-4"
                >
                  <div className="w-15 h-15 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] flex items-center justify-center">
                    <MailCheck className="w-7 h-7" />
                  </div>
                  <h1 className="mt-4 font-display text-[24px] font-extrabold text-[#7A0404]">
                    Instruções enviadas
                  </h1>
                  <p className="mt-2 text-[13.5px] text-[#5A2918] max-w-sm leading-relaxed">
                    Enviamos o link de redefinição para{' '}
                    <strong className="text-[#3F120C]">
                      {forgotEmailFound}
                    </strong>
                    . Verifique sua caixa de entrada ou spam.
                  </p>

                  <div className="mt-6 w-full space-y-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewResetPassword('');
                        setConfirmResetPassword('');
                        setForgotError(null);
                        setStep('reset-password');
                      }}
                      className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-[14px] font-bold shadow-[0_8px_22px_rgba(216,6,7,0.26)]"
                    >
                      Criar nova senha agora
                    </button>

                    <button
                      type="button"
                      onClick={() => setStep('login')}
                      className="w-full h-11 rounded-full border border-[#ECCD99] bg-[#FDF2E2] text-[13px] font-semibold text-[#4E160F] hover:bg-[#FFF4CC]"
                    >
                      Voltar para entrar
                    </button>
                  </div>
                </motion.div>
              )}

              {/* ================= 6. CRIAR NOVA SENHA ================= */}
              {step === 'reset-password' && (
                <motion.div
                  key="step-reset"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={STEP_TRANSITION}
                  className="flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setStep('login')}
                    className="self-start -ml-2 px-2.5 h-10 rounded-xl text-[13px] font-semibold text-[#5A2918] hover:bg-[#FDF2E2] hover:text-[#7A0404] flex items-center gap-1.5 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Cancelar</span>
                  </button>

                  <h1 className="mt-3 font-display text-[24px] font-extrabold text-[#7A0404]">
                    Criar nova senha
                  </h1>
                  <p className="mt-1 text-[13px] text-[#5A2918]">
                    Escolha uma senha segura com pelo menos 6 caracteres para
                    sua conta.
                  </p>

                  {forgotError && (
                    <div
                      role="alert"
                      className="mt-4 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#B91C1C]"
                    >
                      {forgotError}
                    </div>
                  )}

                  <form
                    onSubmit={handleResetPasswordSubmit}
                    className="mt-5 space-y-4"
                  >
                    {forgotDevPreviewCode && (
                      <div className="mt-3 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FFF4CC] border border-[#EBC04D] text-[12px] text-[#8C5800]">
                        <span>
                          Código local:{' '}
                          <strong className="font-mono tracking-wider">
                            {forgotDevPreviewCode}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setResetCodeInput(forgotDevPreviewCode)}
                          className="font-bold underline hover:text-[#7A0404]"
                        >
                          Preencher
                        </button>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="reset-otp-code"
                        className="block text-[12.5px] font-semibold text-[#4E160F] mb-1.5"
                      >
                        Código de 6 dígitos enviado por e-mail
                      </label>
                      <input
                        id="reset-otp-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={resetCodeInput}
                        onChange={(e) =>
                          setResetCodeInput(normalizeDigits(e.target.value).slice(0, 6))
                        }
                        placeholder="000000"
                        className={`${inputBaseClass} px-3.5 font-mono tracking-[0.25em]`}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="reset-new-pw"
                        className="block text-[12.5px] font-semibold text-[#4E160F] mb-1.5"
                      >
                        Nova senha
                      </label>
                      <input
                        id="reset-new-pw"
                        type={showPassword ? 'text' : 'password'}
                        value={newResetPassword}
                        onChange={(e) => setNewResetPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className={`${inputBaseClass} px-3.5`}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="reset-confirm-pw"
                        className="block text-[12.5px] font-semibold text-[#4E160F] mb-1.5"
                      >
                        Confirmar nova senha
                      </label>
                      <input
                        id="reset-confirm-pw"
                        type={showPassword ? 'text' : 'password'}
                        value={confirmResetPassword}
                        onChange={(e) =>
                          setConfirmResetPassword(e.target.value)
                        }
                        placeholder="Repita a nova senha"
                        className={`${inputBaseClass} px-3.5`}
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-[14.5px] font-bold shadow-[0_8px_22px_rgba(216,6,7,0.26)] transition-all"
                    >
                      Salvar nova senha
                    </button>
                  </form>
                </motion.div>
              )}

              {/* ================= 7. COMPLETAR PERFIL GOOGLE ================= */}
              {step === 'complete-google-profile' && googlePendingContext && (
                <motion.div
                  key="step-google-complete"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={STEP_TRANSITION}
                  className="flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setGooglePendingContext(null);
                      setStep('login');
                    }}
                    className="self-start -ml-2 px-2.5 h-10 rounded-xl text-[13px] font-semibold text-[#5A2918] hover:bg-[#FDF2E2] hover:text-[#7A0404] flex items-center gap-1.5 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Voltar</span>
                  </button>

                  <h1 className="mt-2 font-display text-[22px] font-extrabold text-[#7A0404]">
                    Complete seu perfil
                  </h1>
                  <p className="mt-1 text-[13px] text-[#5A2918]">
                    E-mail Google confirmado: <strong>{googlePendingContext.email}</strong>. Informe seu CPF e data de nascimento para ativar seu cartão no caixa.
                  </p>

                  {regError && (
                    <div
                      role="alert"
                      className="mt-3 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#B91C1C]"
                    >
                      {regError}
                    </div>
                  )}

                  <form
                    onSubmit={handleCompleteGoogleProfileSubmit}
                    className="mt-4 space-y-3.5"
                  >
                    <div>
                      <label className="block text-[12px] font-semibold text-[#4E160F] mb-1">
                        Nome completo
                      </label>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Seu nome completo"
                        className={`${inputBaseClass} px-3.5`}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-[#4E160F] mb-1">
                          CPF (titular)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={cpf}
                          onChange={(e) => setCpf(formatCpfInput(e.target.value))}
                          placeholder="000.000.000-00"
                          className={`${inputBaseClass} px-3.5`}
                        />
                        {normalizeDigits(cpf).length === 11 && !isCpfValid && (
                          <p className="mt-1 text-[11px] font-semibold text-[#B91C1C]">
                            CPF inválido
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[12px] font-semibold text-[#4E160F] mb-1">
                          Data de nascimento
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={birthDateMasked}
                          onChange={(e) =>
                            setBirthDateMasked(formatBirthMask(e.target.value))
                          }
                          placeholder="DD/MM/AAAA"
                          className={`${inputBaseClass} px-3.5`}
                        />
                        {isMinorWarning && (
                          <p className="mt-1 text-[11px] font-semibold text-[#B91C1C]">
                            Necessário ter 18 anos ou mais
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold text-[#4E160F] mb-1">
                          Celular (WhatsApp)
                        </label>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
                          placeholder="(86) 99999-0000"
                          className={`${inputBaseClass} px-3.5`}
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-semibold text-[#4E160F] mb-1">
                          Código de indicação (opcional)
                        </label>
                        <input
                          type="text"
                          value={referralCode}
                          onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                          placeholder="EX: PAO123"
                          className={`${inputBaseClass} px-3.5 uppercase`}
                        />
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 text-[12px] text-[#5A2918] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="mt-0.5 rounded border-[#ECCD99] text-[#D80607] focus:ring-[#D80607]"
                      />
                      <span>
                        Li e aceito os{' '}
                        <button
                          type="button"
                          onClick={() => onOpenLegalRoute('termos')}
                          className="font-bold underline text-[#7A0404]"
                        >
                          Termos de Uso
                        </button>{' '}
                        e a{' '}
                        <button
                          type="button"
                          onClick={() => onOpenLegalRoute('privacidade')}
                          className="font-bold underline text-[#7A0404]"
                        >
                          Política de Privacidade
                        </button>
                        .
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-[14.5px] font-bold shadow-[0_8px_22px_rgba(216,6,7,0.26)] flex items-center justify-center gap-2 transition-all"
                    >
                      {busy && busyAction === 'complete-google' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Salvando perfil...</span>
                        </>
                      ) : (
                        <span>Ativar meu Clube Senhor Pão</span>
                      )}
                    </button>
                  </form>
                </motion.div>
              )}

              {/* ================= 8. ADMIN 2FA CHALLENGE ================= */}
              {step === 'admin-2fa' && admin2faChallenge && (
                <motion.div
                  key="step-admin-2fa"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={STEP_TRANSITION}
                >
                  <Admin2faChallenge
                    pending2faToken={admin2faChallenge.pending2faToken}
                    needsEnrollment={admin2faChallenge.needsEnrollment}
                    maskedEmail={admin2faChallenge.maskedEmail}
                    staffName={admin2faChallenge.staffName}
                    onVerified={({ staff, db: verifiedDb }) => {
                      setAdmin2faChallenge(null);
                      if (onStaffAuthenticated) {
                        onStaffAuthenticated(verifiedDb, staff);
                      }
                    }}
                    onCancel={() => {
                      setPending2faToken(null);
                      setAdmin2faChallenge(null);
                      setStep('login');
                    }}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          </div>
        </main>
      </div>
    </div>
  );
}
