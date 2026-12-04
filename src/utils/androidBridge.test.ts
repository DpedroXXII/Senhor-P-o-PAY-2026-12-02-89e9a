import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveAndroidBackAction } from './androidBridge';

describe('resolveAndroidBackAction', () => {
  it('prioritizes open modals, then open stack pages, then tab navigation', () => {
    assert.equal(
      resolveAndroidBackAction({
        qrModalOpen: true,
        hasSelectedTransaction: true,
        hasOpenPage: true,
        activeTab: 'historico',
      }),
      'close-qr-modal'
    );

    assert.equal(
      resolveAndroidBackAction({
        qrModalOpen: false,
        hasSelectedTransaction: true,
        hasOpenPage: true,
        activeTab: 'historico',
      }),
      'close-receipt-modal'
    );

    assert.equal(
      resolveAndroidBackAction({
        qrModalOpen: false,
        hasSelectedTransaction: false,
        hasOpenPage: true,
        activeTab: 'carteira',
      }),
      'close-page'
    );
  });

  it('returns from configuracoes to perfil and from other tabs to carteira', () => {
    assert.equal(
      resolveAndroidBackAction({
        qrModalOpen: false,
        hasSelectedTransaction: false,
        hasOpenPage: false,
        activeTab: 'configuracoes',
      }),
      'back-from-settings'
    );

    assert.equal(
      resolveAndroidBackAction({
        qrModalOpen: false,
        hasSelectedTransaction: false,
        hasOpenPage: false,
        activeTab: 'resgatar',
      }),
      'go-home-tab'
    );

    assert.equal(
      resolveAndroidBackAction({
        qrModalOpen: false,
        hasSelectedTransaction: false,
        hasOpenPage: false,
        activeTab: 'carteira',
      }),
      'exit-app'
    );
  });
});
