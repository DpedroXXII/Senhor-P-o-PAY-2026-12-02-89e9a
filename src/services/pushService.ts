import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { accounts, devicePushTokens } from '../db/schema.ts';
import { adminMessaging } from '../lib/firebase-admin.ts';
import {
  ANDROID_PUSH_CHANNEL,
  isNotificationAllowedByPrefs,
} from '../utils/pushValidation.ts';
import type { NotificationItem } from '../domain/types.ts';

export interface PushDispatchResult {
  attempted: number;
  sent: number;
  failed: number;
  invalidTokensRemoved: number;
  skippedReason?: string;
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/unregistered',
]);

async function sendMulticastBatch(
  tokens: string[],
  payload: {
    title: string;
    body: string;
    data?: Record<string, string>;
  }
): Promise<PushDispatchResult> {
  if (tokens.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, invalidTokensRemoved: 0 };
  }

  let sent = 0;
  let failed = 0;
  const staleTokens: string[] = [];

  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    try {
      const response = await adminMessaging.sendEachForMulticast({
        tokens: chunk,
        notification: {
          title: payload.title.slice(0, 120),
          body: payload.body.slice(0, 240),
        },
        data: payload.data || {},
        android: {
          priority: 'high',
          notification: {
            channelId: ANDROID_PUSH_CHANNEL.id,
            sound: 'default',
            color: '#EC0908',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
            },
          },
        },
      });

      sent += response.successCount;
      failed += response.failureCount;

      response.responses.forEach((res, idx) => {
        if (!res.success && res.error?.code && INVALID_TOKEN_CODES.has(res.error.code)) {
          staleTokens.push(chunk[idx]);
        }
      });
    } catch (error) {
      // Gracefully degrade if GCP credentials are unavailable in local preview
      const message = error instanceof Error ? error.message : 'FCM dispatch unavailable';
      console.warn('FCM multicast dispatch skipped/failed:', message);
      return {
        attempted: tokens.length,
        sent,
        failed: tokens.length - sent,
        invalidTokensRemoved: 0,
        skippedReason: 'fcm_credentials_unavailable',
      };
    }
  }

  if (staleTokens.length > 0) {
    try {
      await db
        .update(devicePushTokens)
        .set({ enabled: false, updatedAt: new Date() })
        .where(inArray(devicePushTokens.token, staleTokens));
    } catch (cleanupErr) {
      console.warn('Failed to disable stale FCM tokens:', cleanupErr);
    }
  }

  return {
    attempted: tokens.length,
    sent,
    failed,
    invalidTokensRemoved: staleTokens.length,
  };
}

export async function dispatchPushToAccounts(params: {
  accountIds: string[];
  title: string;
  body: string;
  category: NotificationItem['category'];
  data?: Record<string, string>;
}): Promise<PushDispatchResult> {
  if (params.accountIds.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, invalidTokensRemoved: 0 };
  }

  const accountRows = await db
    .select({
      accountId: accounts.accountId,
      notificacoes: accounts.notificacoes,
      excluida: accounts.excluida,
    })
    .from(accounts)
    .where(inArray(accounts.accountId, params.accountIds));

  const eligibleAccountIds = accountRows
    .filter(
      (acc) =>
        !acc.excluida &&
        isNotificationAllowedByPrefs(params.category, acc.notificacoes)
    )
    .map((acc) => acc.accountId);

  if (eligibleAccountIds.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, invalidTokensRemoved: 0 };
  }

  const tokenRows = await db
    .select({ token: devicePushTokens.token })
    .from(devicePushTokens)
    .where(
      and(
        inArray(devicePushTokens.accountId, eligibleAccountIds),
        eq(devicePushTokens.enabled, true)
      )
    );

  const uniqueTokens = Array.from(new Set(tokenRows.map((r) => r.token)));
  return sendMulticastBatch(uniqueTokens, {
    title: params.title,
    body: params.body,
    data: {
      category: params.category,
      ...(params.data || {}),
    },
  });
}
