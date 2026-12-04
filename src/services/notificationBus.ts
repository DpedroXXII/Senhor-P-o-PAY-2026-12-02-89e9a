import type { NotificationItem } from '../domain/types.ts';

type NotificationListener = (notification: NotificationItem) => void;

const listenersByAccount = new Map<string, Set<NotificationListener>>();

export function subscribeAccountNotifications(
  accountId: string,
  listener: NotificationListener
): () => void {
  let set = listenersByAccount.get(accountId);
  if (!set) {
    set = new Set<NotificationListener>();
    listenersByAccount.set(accountId, set);
  }
  set.add(listener);

  return () => {
    const current = listenersByAccount.get(accountId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      listenersByAccount.delete(accountId);
    }
  };
}

export function publishNotificationToAccount(
  accountId: string,
  notification: NotificationItem
): void {
  const set = listenersByAccount.get(accountId);
  if (!set || set.size === 0) return;
  for (const listener of set) {
    try {
      listener(notification);
    } catch {
      // ignore broken stream listeners
    }
  }
}
