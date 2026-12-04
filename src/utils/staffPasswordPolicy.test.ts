import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateStrongStaffPassword,
  validateStrongStaffPassword,
} from './staffPasswordPolicy.ts';

describe('staffPasswordPolicy', () => {
  it('rejeita senhas fracas ou curtas', () => {
    assert.equal(validateStrongStaffPassword('1234').valid, false);
    assert.equal(validateStrongStaffPassword('12345678').valid, false);
    assert.equal(validateStrongStaffPassword('senhapadaria').valid, false);
    assert.equal(validateStrongStaffPassword('Senha2026').valid, false);
    assert.equal(validateStrongStaffPassword('Senha 2026!').valid, false);
  });

  it('aceita senhas fortes com maiúscula, minúscula, número e símbolo', () => {
    const res = validateStrongStaffPassword('P@daria2026');
    assert.equal(res.valid, true);
    assert.equal(res.checks.minLength, true);
    assert.equal(res.checks.hasUpper, true);
    assert.equal(res.checks.hasLower, true);
    assert.equal(res.checks.hasNumber, true);
    assert.equal(res.checks.hasSymbol, true);
  });

  it('gera senhas aleatórias que sempre cumprem a política forte', () => {
    for (let i = 0; i < 10; i++) {
      const pwd = generateStrongStaffPassword(12);
      assert.equal(pwd.length, 12);
      assert.equal(validateStrongStaffPassword(pwd).valid, true);
    }
  });
});
