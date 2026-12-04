import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BiometryErrorType,
  BiometryType,
} from '@aparajita/capacitor-biometric-auth';
import {
  BIOMETRIC_PREFS_KEY,
  getBiometryDisplayMeta,
  mapBiometryErrorMessage,
  maskEmailForBiometricCard,
  readBiometricPrefs,
  shouldShowBiometricGate,
  writeBiometricPrefs,
} from './biometricHelpers';

test('getBiometryDisplayMeta maps iOS and Android biometry types', () => {
  assert.equal(getBiometryDisplayMeta(BiometryType.faceId).label, 'Face ID');
  assert.equal(getBiometryDisplayMeta(BiometryType.faceId).iconKind, 'face');
  assert.equal(
    getBiometryDisplayMeta(BiometryType.fingerprintAuthentication).label,
    'Impressão Digital'
  );
  assert.equal(
    getBiometryDisplayMeta(BiometryType.fingerprintAuthentication).iconKind,
    'fingerprint'
  );
});

test('mapBiometryErrorMessage translates known BiometryErrorType codes', () => {
  assert.match(
    mapBiometryErrorMessage(BiometryErrorType.userCancel),
    /cancelada/i
  );
  assert.match(
    mapBiometryErrorMessage(BiometryErrorType.biometryLockout),
    /tentativas/i
  );
  assert.match(
    mapBiometryErrorMessage(BiometryErrorType.authenticationFailed),
    /não reconhecida/i
  );
});

test('shouldShowBiometricGate respects direct system routes and resolution state', () => {
  assert.equal(
    shouldShowBiometricGate({
      biometricEnabled: true,
      isDirectSystemRoute: false,
      biometricStepResolved: false,
    }),
    true
  );
  assert.equal(
    shouldShowBiometricGate({
      biometricEnabled: true,
      isDirectSystemRoute: true,
      biometricStepResolved: false,
    }),
    false
  );
  assert.equal(
    shouldShowBiometricGate({
      biometricEnabled: false,
      isDirectSystemRoute: false,
      biometricStepResolved: false,
    }),
    false
  );
  assert.equal(
    shouldShowBiometricGate({
      biometricEnabled: true,
      isDirectSystemRoute: false,
      biometricStepResolved: true,
    }),
    false
  );
});

test('maskEmailForBiometricCard hides middle characters cleanly', () => {
  assert.equal(
    maskEmailForBiometricCard('julyana.nunes@exemplo.com.br'),
    'ju•••••@exemplo.com.br'
  );
});

test('biometric prefs read defaults and persist updates', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  assert.equal(readBiometricPrefs(mockStorage).enabled, true);

  writeBiometricPrefs(
    {
      enabled: false,
      lastAccountId: 'acc-titular-01',
      lastMemberId: 'mem-titular-01',
      lastMemberName: 'Julyana Nunes',
    },
    mockStorage
  );
  assert.ok(store.has(BIOMETRIC_PREFS_KEY));
  const loaded = readBiometricPrefs(mockStorage);
  assert.equal(loaded.enabled, false);
  assert.equal(loaded.lastMemberName, 'Julyana Nunes');
});
