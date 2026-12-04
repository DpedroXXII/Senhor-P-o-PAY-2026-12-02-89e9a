import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';

export type BackButtonAction =
  | 'close-qr-modal'
  | 'close-voucher-modal'
  | 'close-receipt-modal'
  | 'close-page'
  | 'back-from-settings'
  | 'go-home-tab'
  | 'exit-app';

export interface BackButtonNavigationState {
  qrModalOpen: boolean;
  hasActiveVoucherModal?: boolean;
  hasSelectedTransaction: boolean;
  hasOpenPage?: boolean;
  activeTab: string;
}

export function resolveAndroidBackAction(
  state: BackButtonNavigationState
): BackButtonAction {
  if (state.qrModalOpen) return 'close-qr-modal';
  if (state.hasActiveVoucherModal) return 'close-voucher-modal';
  if (state.hasSelectedTransaction) return 'close-receipt-modal';
  if (state.hasOpenPage) return 'close-page';
  if (state.activeTab === 'configuracoes' || state.activeTab === 'settings') {
    return 'back-from-settings';
  }
  if (state.activeTab !== 'carteira') return 'go-home-tab';
  return 'exit-app';
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function configureNativeStatusBar(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setBackgroundColor({ color: '#FFF8F5' });
    await StatusBar.setStyle({ style: Style.Light });
  } catch {
    // Ignorar se plugin não estiver disponível
  }
}

export function subscribeAndroidBackButton(
  getState: () => BackButtonNavigationState,
  handlers: {
    onCloseQrModal: () => void;
    onCloseVoucherModal?: () => void;
    onCloseReceiptModal: () => void;
    onClosePage?: () => void;
    onBackFromSettings: () => void;
    onGoHomeTab: () => void;
  }
): () => void {
  if (!isNativeAndroid()) {
    return () => {};
  }

  let removed = false;
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  CapApp.addListener('backButton', () => {
    const action = resolveAndroidBackAction(getState());
    switch (action) {
      case 'close-qr-modal':
        handlers.onCloseQrModal();
        break;
      case 'close-voucher-modal':
        handlers.onCloseVoucherModal?.();
        break;
      case 'close-receipt-modal':
        handlers.onCloseReceiptModal();
        break;
      case 'close-page':
        handlers.onClosePage?.();
        break;
      case 'back-from-settings':
        handlers.onBackFromSettings();
        break;
      case 'go-home-tab':
        handlers.onGoHomeTab();
        break;
      case 'exit-app':
        CapApp.minimizeApp().catch(() => {
          CapApp.exitApp().catch(() => {});
        });
        break;
    }
  })
    .then((handle) => {
      if (removed) {
        handle.remove().catch(() => {});
      } else {
        listenerHandle = handle;
      }
    })
    .catch(() => {});

  return () => {
    removed = true;
    listenerHandle?.remove().catch(() => {});
  };
}
