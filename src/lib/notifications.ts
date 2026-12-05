import { showToast } from './toast';

export type NotificationStatus = 'granted' | 'denied' | 'default' | 'unsupported';

export function getNotificationStatus(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationStatus> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'unsupported';
  }
}

export async function sendLocalNotification(
  title: string,
  body: string,
  tag = 'kakeibo-alert',
  variant: 'info' | 'warning' | 'error' = 'info',
  sendOsNotification = true,
): Promise<boolean> {
  showToast(body ? `${title} · ${body}` : title, variant === 'error' ? 'error' : 'info');

  if (!sendOsNotification) {
    return false;
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, {
          body,
          tag,
        });
        return true;
      }
    }
    new Notification(title, { body, tag });
    return true;
  } catch {
    return false;
  }
}
