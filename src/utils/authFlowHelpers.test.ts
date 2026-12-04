import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePasswordStrength,
  formatBirthMask,
  getKnobAngleDeg,
  getOvenTemperature,
  getSplashStage,
  parseBirthMaskToYmd,
  readPersistedSession,
  SESSION_STORAGE_KEY,
  writePersistedSession,
} from './authFlowHelpers';

test('getSplashStage progresses through all 3 bakery stages', () => {
  assert.equal(getSplashStage(0).label, 'Ligando o forno...');
  assert.equal(getSplashStage(35).label, 'Ligando o forno...');
  assert.equal(getSplashStage(50).label, 'Aquecendo a fornada...');
  assert.equal(getSplashStage(80).label, 'Fornada pronta!');
  assert.equal(getSplashStage(120).label, 'Fornada pronta!');
});

test('getKnobAngleDeg and getOvenTemperature map 0-100% cleanly', () => {
  assert.equal(getKnobAngleDeg(0), -135);
  assert.equal(getKnobAngleDeg(50), 0);
  assert.equal(getKnobAngleDeg(100), 135);
  assert.equal(getOvenTemperature(0), 25);
  assert.equal(getOvenTemperature(100), 220);
});

test('formatBirthMask and parseBirthMaskToYmd validate real calendar dates', () => {
  assert.equal(formatBirthMask('15081992'), '15/08/1992');
  assert.equal(parseBirthMaskToYmd('15/08/1992'), '1992-08-15');
  assert.equal(parseBirthMaskToYmd('31/02/1992'), null);
  assert.equal(parseBirthMaskToYmd('99/99/2000'), null);
});

test('evaluatePasswordStrength returns expected levels', () => {
  assert.equal(evaluatePasswordStrength('').level, 0);
  assert.equal(evaluatePasswordStrength('1234').level, 1);
  assert.equal(evaluatePasswordStrength('123456').level, 2);
  assert.equal(evaluatePasswordStrength('Senha123').level, 3);
});

test('session persistence reads, writes, and clears cleanly', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  assert.equal(readPersistedSession(mockStorage), null);

  writePersistedSession(
    { accountId: 'acc-titular-01', memberId: 'mem-titular-01' },
    mockStorage
  );
  assert.ok(store.has(SESSION_STORAGE_KEY));
  assert.deepEqual(readPersistedSession(mockStorage), {
    accountId: 'acc-titular-01',
    memberId: 'mem-titular-01',
  });

  writePersistedSession(null, mockStorage);
  assert.equal(readPersistedSession(mockStorage), null);
});
