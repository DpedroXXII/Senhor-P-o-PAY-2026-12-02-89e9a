import { Capacitor } from '@capacitor/core';
import {
  AndroidBiometryStrength,
  BiometricAuth,
  BiometryError,
  BiometryErrorType,
  BiometryType,
  type CheckBiometryResult,
} from '@aparajita/capacitor-biometric-auth';
import {
  getBiometryDisplayMeta,
  mapBiometryErrorMessage,
  type BiometryDisplayMeta,
} from '../utils/biometricHelpers';

export interface BiometricAvailability {
  isNative: boolean;
  isAvailable: boolean;
  biometryType: BiometryType;
  meta: BiometryDisplayMeta;
  deviceIsSecure: boolean;
  reason?: string;
}

export interface BiometricAuthAttemptResult {
  success: boolean;
  cancelled?: boolean;
  fallbackRequested?: boolean;
  errorCode?: BiometryErrorType | string;
  errorMessage?: string;
}

/**
 * Detecta se a biometria nativa (Face ID / Touch ID / Impressão Digital)
 * está disponível via @aparajita/capacitor-biometric-auth.
 * Em navegadores web (preview), retorna um estado seguro pronto para
 * verificação interativa no app sem usar window.confirm().
 */
export async function checkBiometricAvailability(): Promise<BiometricAvailability> {
  const isNative = (() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  })();

  if (!isNative) {
    // Em ambiente web, configura metadados simulados para inspeção fiel da UI
    const isAppleLike =
      typeof navigator !== 'undefined' &&
      /iPhone|iPad|Macintosh/i.test(navigator.userAgent);
    const simulatedType = isAppleLike
      ? BiometryType.faceId
      : BiometryType.fingerprintAuthentication;

    try {
      await BiometricAuth.setBiometryType(simulatedType);
      await BiometricAuth.setBiometryIsEnrolled(true);
      await BiometricAuth.setDeviceIsSecure(true);
    } catch {
      // ignora se o plugin web não suportar simulação
    }

    return {
      isNative: false,
      isAvailable: true,
      biometryType: simulatedType,
      meta: getBiometryDisplayMeta(simulatedType),
      deviceIsSecure: true,
    };
  }

  try {
    const info: CheckBiometryResult = await BiometricAuth.checkBiometry();
    const effectiveType =
      info.biometryType !== BiometryType.none
        ? info.biometryType
        : info.biometryTypes[0] ?? BiometryType.none;

    return {
      isNative: true,
      isAvailable: info.isAvailable || info.deviceIsSecure,
      biometryType: effectiveType,
      meta: getBiometryDisplayMeta(effectiveType),
      deviceIsSecure: info.deviceIsSecure,
      reason: info.reason || undefined,
    };
  } catch {
    return {
      isNative: true,
      isAvailable: false,
      biometryType: BiometryType.none,
      meta: getBiometryDisplayMeta(BiometryType.none),
      deviceIsSecure: false,
      reason: 'Não foi possível verificar a biometria do aparelho.',
    };
  }
}

/**
 * Executa a autenticação biométrica via Capacitor Biometric Auth.
 * Em iOS/Android chama o prompt nativo do sistema (Face ID / BiometricPrompt).
 * Em ambiente web executa uma verificação assíncrona limpa para prévia interativa
 * sem recorrer a window.confirm().
 */
export async function authenticateWithBiometrics(params?: {
  reason?: string;
}): Promise<BiometricAuthAttemptResult> {
  const isNative = (() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  })();

  const reason =
    params?.reason ||
    'Confirme sua identidade para acessar o Clube Senhor Pão';

  if (!isNative) {
    // No preview web evitamos window.confirm() (bloqueado em iframes) e simulamos a leitura do sensor
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 680);
    });
    return { success: true };
  }

  try {
    await BiometricAuth.authenticate({
      reason,
      cancelTitle: 'Usar e-mail e senha',
      allowDeviceCredential: true,
      iosFallbackTitle: 'Usar senha',
      androidTitle: 'Clube Senhor Pão',
      androidSubtitle: 'Acesso rápido com biometria',
      androidConfirmationRequired: false,
      androidBiometryStrength: AndroidBiometryStrength.weak,
    });
    return { success: true };
  } catch (err) {
    const code =
      err instanceof BiometryError
        ? err.code
        : typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : undefined;

    const cancelled =
      code === BiometryErrorType.userCancel ||
      code === BiometryErrorType.appCancel ||
      code === BiometryErrorType.systemCancel;
    const fallbackRequested = code === BiometryErrorType.userFallback;

    return {
      success: false,
      cancelled,
      fallbackRequested,
      errorCode: code,
      errorMessage: mapBiometryErrorMessage(code),
    };
  }
}
