import { Capacitor } from '@capacitor/core';
import {
  ANDROID_PUSH_CHANNEL,
  isNotificationAllowedByPrefs,
  isValidPushToken,
  normalizePushPlatform,
  type PushPlatform,
} from './pushValidation';

export {
  ANDROID_PUSH_CHANNEL,
  isNotificationAllowedByPrefs,
  isValidPushToken,
  normalizePushPlatform,
  type PushPlatform,
};

let activePushToken: string | null = null;
let listenersBound = false;

export function getRegisteredNativePushToken(): string | null {
  return activePushToken;
}

export interface NativePushCallbacks {
  onTokenRegistered: (token: string, platform: PushPlatform) => void | Promise<void>;
  onForegroundNotification?: (payload: {
    title?: string;
    body?: string;
    data?: Record<string, string>;
  }) => void;
  onNotificationTapped?: (data?: Record<string, string>) => void;
}

/**
 * Initializes native Android/iOS Push Notifications (FCM via Capacitor).
 * Safely no-ops on desktop/mobile web browsers.
 */
export async function initNativePushNotifications(
  callbacks: NativePushCallbacks
): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const platform = normalizePushPlatform(Capacitor.getPlatform());

    if (platform === 'android' && typeof PushNotifications.createChannel === 'function') {
      try {
        await PushNotifications.createChannel(ANDROID_PUSH_CHANNEL);
      } catch {
        // Ignore channel creation failures on older Android APIs
      }
    }

    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt' || permStatus.receive === 'prompt-with-rationale') {
      permStatus = await PushNotifications.requestPermissions();
    }
    if (permStatus.receive !== 'granted') {
      return () => {};
    }

    if (listenersBound) {
      await PushNotifications.removeAllListeners();
      listenersBound = false;
    }

    await PushNotifications.addListener('registration', (tokenData) => {
      if (isValidPushToken(tokenData?.value)) {
        activePushToken = tokenData.value.trim();
        void callbacks.onTokenRegistered(activePushToken, platform);
      }
    });

    await PushNotifications.addListener('registrationError', () => {
      // Silently ignore when google-services.json is not yet attached in dev builds
    });

    await PushNotifications.addListener('pushNotificationReceived', (notification) => {
      callbacks.onForegroundNotification?.({
        title: notification.title,
        body: notification.body,
        data: (notification.data as Record<string, string> | undefined) || undefined,
      });
    });

    await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      callbacks.onNotificationTapped?.(
        (action.notification?.data as Record<string, string> | undefined) || undefined
      );
    });

    listenersBound = true;
    await PushNotifications.register();

    return () => {
      void PushNotifications.removeAllListeners().then(() => {
        listenersBound = false;
      });
    };
  } catch {
    return () => {};
  }
}

export function clearRegisteredNativePushToken(): string | null {
  const prev = activePushToken;
  activePushToken = null;
  return prev;
}

export function getBrowserNotificationPermission():
  | NotificationPermission
  | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Capacitor.isNativePlatform()) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Capacitor.isNativePlatform()) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function showBrowserNotification(payload: {
  title: string;
  body: string;
  data?: Record<string, string>;
}): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Capacitor.isNativePlatform()) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, {
          body: payload.body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          data: payload.data,
        });
        return;
      }
    }
    new Notification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
    });
  } catch {
    // ignore browser notification display failures
  }
}
