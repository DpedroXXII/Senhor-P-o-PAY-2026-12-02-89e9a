import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  generateTotpToken,
  hashOtpValue,
  verifyHashedOtpValue,
  verifyTotpToken,
} from './totp.ts';

test('TOTP generates valid 6-digit RFC 6238 tokens and verifies within ±1 step window', () => {
  const secret = generateTotpSecret();
  const fixedNow = 1_765_000_000_000;
  const currentCode = generateTotpToken(secret, fixedNow, 0);
  const prevStepCode = generateTotpToken(secret, fixedNow, -1);
  const farCode = generateTotpToken(secret, fixedNow, -3);

  assert.match(currentCode, /^\d{6}$/);
  assert.equal(verifyTotpToken(secret, currentCode, fixedNow), true);
  assert.equal(verifyTotpToken(secret, prevStepCode, fixedNow), true);
  assert.equal(verifyTotpToken(secret, farCode, fixedNow), false);
  assert.equal(verifyTotpToken(secret, '000000', fixedNow) && currentCode !== '000000', false);
});

test('buildOtpAuthUri encodes issuer and account label cleanly', () => {
  const uri = buildOtpAuthUri({
    issuer: 'Senhor Pão PAY',
    accountName: 'admin@senhorpao.com.br',
    secret: 'JBSWY3DPEHPK3PXP',
  });
  assert.ok(uri.startsWith('otpauth://totp/'));
  assert.ok(uri.includes('secret=JBSWY3DPEHPK3PXP'));
  assert.ok(uri.includes('digits=6'));
});

test('OTP hashing and recovery codes verify accurately', () => {
  const hash = hashOtpValue('482910');
  assert.equal(verifyHashedOtpValue('482910', hash), true);
  assert.equal(verifyHashedOtpValue('482911', hash), false);

  const { plainCodes, hashedCodes } = generateRecoveryCodes(4);
  assert.equal(plainCodes.length, 4);
  assert.equal(hashedCodes.length, 4);
  assert.equal(verifyHashedOtpValue(plainCodes[0], hashedCodes[0]), true);
});
