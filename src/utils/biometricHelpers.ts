import {
  BiometryErrorType,
  BiometryType,
} from '@aparajita/capacitor-biometric-auth';

export const BIOMETRIC_PREFS_KEY = 'senhor_pao_biometric_prefs_v1';

export interface BiometricPreferences {
  enabled: boolean;
  lastAccountId?: string;
  lastMemberId?: string;
  lastMemberName?: string;
  lastEmailMasked?: string;
}

export interface BiometryDisplayMeta {
  label: string;
  shortLabel: string;
  iconKind: 'face' | 'fingerprint' | 'shield';
}

export function getBiometryDisplayMeta(
  type: BiometryType
): BiometryDisplayMeta {
  switch (type) {
    case BiometryType.faceId:
      return {
        label: 'Face ID',
        shortLabel: 'Face ID',
        iconKind: 'face',
      };
    case BiometryType.faceAuthentication:
      return {
        label: 'Reconhecimento Facial',
        shortLabel: 'Rosto',
        iconKind: 'face',
      };
    case BiometryType.touchId:
      return {
        label: 'Touch ID',
        shortLabel: 'Touch ID',
        iconKind: 'fingerprint',
      };
    case BiometryType.fingerprintAuthentication:
      return {
        label: 'Impressão Digital',
        shortLabel: 'Digital',
        iconKind: 'fingerprint',
      };
    case BiometryType.irisAuthentication:
      return {
        label: 'Leitura de Íris',
        shortLabel: 'Íris',
        iconKind: 'face',
      };
    default:
      return {
        label: 'Biometria do Dispositivo',
        shortLabel: 'Biometria',
        iconKind: 'fingerprint',
      };
  }
}

export function mapBiometryErrorMessage(
  code: BiometryErrorType | string | undefined
): string {
  switch (code) {
    case BiometryErrorType.userCancel:
    case BiometryErrorType.appCancel:
    case BiometryErrorType.systemCancel:
      return 'Verificação cancelada. Toque abaixo para tentar novamente ou entre com sua senha.';
    case BiometryErrorType.userFallback:
      return 'Sem problema! Você pode entrar usando seu e-mail e senha.';
    case BiometryErrorType.biometryLockout:
      return 'Muitas tentativas na biometria. Aguarde alguns instantes ou entre com sua senha.';
    case BiometryErrorType.authenticationFailed:
      return 'Biometria não reconhecida. Tente novamente posicionando bem o dedo ou rosto.';
    case BiometryErrorType.biometryNotEnrolled:
      return 'Nenhuma biometria cadastrada neste aparelho. Use seu e-mail e senha para entrar.';
    case BiometryErrorType.biometryNotAvailable:
      return 'Biometria indisponível neste aparelho. Entre normalmente com e-mail e senha.';
    case BiometryErrorType.passcodeNotSet:
    case BiometryErrorType.noDeviceCredential:
      return 'Ative um PIN ou bloqueio de tela no aparelho para usar o acesso biométrico.';
    default:
      return 'Não foi possível validar sua biometria agora. Tente novamente ou use sua senha.';
  }
}

export function maskEmailForBiometricCard(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 2) return trimmed;
  const user = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex);
  return `${user.slice(0, 2)}${'•'.repeat(Math.min(5, user.length - 2))}${domain}`;
}

export function shouldShowBiometricGate(params: {
  biometricEnabled: boolean;
  isDirectSystemRoute: boolean;
  biometricStepResolved: boolean;
}): boolean {
  if (params.isDirectSystemRoute) return false;
  if (!params.biometricEnabled) return false;
  return !params.biometricStepResolved;
}

export function readBiometricPrefs(
  storage?: Pick<Storage, 'getItem'>
): BiometricPreferences {
  try {
    const target =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return { enabled: true };
    const raw = target.getItem(BIOMETRIC_PREFS_KEY);
    if (!raw) return { enabled: true };
    const parsed = JSON.parse(raw) as Partial<BiometricPreferences>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      lastAccountId:
        typeof parsed.lastAccountId === 'string'
          ? parsed.lastAccountId
          : undefined,
      lastMemberId:
        typeof parsed.lastMemberId === 'string'
          ? parsed.lastMemberId
          : undefined,
      lastMemberName:
        typeof parsed.lastMemberName === 'string'
          ? parsed.lastMemberName
          : undefined,
      lastEmailMasked:
        typeof parsed.lastEmailMasked === 'string'
          ? parsed.lastEmailMasked
          : undefined,
    };
  } catch {
    return { enabled: true };
  }
}

export function writeBiometricPrefs(
  prefs: BiometricPreferences,
  storage?: Pick<Storage, 'setItem'>
): void {
  try {
    const target =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return;
    target.setItem(BIOMETRIC_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}
