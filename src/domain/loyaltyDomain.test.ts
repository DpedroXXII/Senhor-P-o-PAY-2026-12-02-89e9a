import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_PROGRAM_RULES,
  calcularPontos,
  mascararCPF,
  runAllRuleTests,
  saldoDoMembro,
} from './loyaltyDomain';
import { createSeedDatabase } from './seedDatabase';

describe('Senhor Pão — Regras do Programa de Fidelidade', () => {
  it('executa todos os 13 testes obrigatórios com sucesso', () => {
    const results = runAllRuleTests(DEFAULT_PROGRAM_RULES);
    assert.equal(results.length, 13);
    for (const r of results) {
      assert.equal(r.passou, true, `Teste #${r.id} (${r.nome}) falhou: ${r.detalhe}`);
    }
  });

  it('recalcula imediatamente quando programRules é alterado', () => {
    const customRules = {
      ...DEFAULT_PROGRAM_RULES,
      reaisPorPonto: 10,
      valorPontoReais: 0.1,
      diaPontosDobro: 3, // Quarta-feira
      multiplicadorDobro: 3,
    };
    const wed = new Date('2026-04-08T12:00:00.000Z');
    const thu = new Date('2026-04-09T12:00:00.000Z');
    const resNormal = calcularPontos({
      valorPagoDinheiro: 50,
      purchaseDate: thu,
      rules: customRules,
    });
    assert.equal(resNormal.finalPoints, 5);
    assert.equal(resNormal.doubleDayApplied, false);

    const resDouble = calcularPontos({
      valorPagoDinheiro: 50,
      purchaseDate: wed,
      rules: customRules,
    });
    assert.equal(resDouble.finalPoints, 15);
    assert.equal(resDouble.doubleDayApplied, true);
  });

  it('gera seed database coerente (titular ativo, apenas titulares, lotes > 12m, alerta 30 dias)', () => {
    const now = new Date('2026-04-10T12:00:00.000Z');
    const db = createSeedDatabase(now);
    const titular = db.members.find((m) => m.memberId === 'mem-titular-01')!;
    assert.equal(db.members.every((m) => m.isTitular), true);

    const bal = saldoDoMembro({
      memberId: titular.memberId,
      lots: db.lots,
      reservations: db.reservations,
      debtPoints: 0,
      now,
      rules: db.programRules,
    });
    assert.equal(bal.netPoints, 175);
    assert.equal(bal.expiringSoonPoints, 35);

    // Nunca expor CPF completo em logs de auditoria
    for (const log of db.auditLogs) {
      assert.equal(log.targetDescription.includes('52998224725'), false);
    }
    assert.equal(mascararCPF('52998224725'), '***.982.247-**');
  });
});
