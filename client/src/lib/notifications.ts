const KEY = 'chat.notifications';

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function preference(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function notificationsEnabled(): boolean {
  return notificationsSupported() && Notification.permission === 'granted' && preference() !== 'off';
}

/** Must be called from a user gesture (click), or browsers ignore the request. */
export async function enableNotifications(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  const permission = await Notification.requestPermission();
  if (permission === 'granted') {
    try {
      localStorage.setItem(KEY, 'on');
    } catch {
      /* ignore */
    }
  }
  return permission;
}

export function disableNotifications(): void {
  try {
    localStorage.setItem(KEY, 'off');
  } catch {
    /* ignore */
  }
}

export function showNotification(title: string, body: string, options: { tag: string; icon?: string; onClick?: () => void }) {
  if (!notificationsEnabled()) return;
  try {
    const notification = new Notification(title, { body, tag: options.tag, icon: options.icon });
    notification.onclick = () => {
      window.focus();
      options.onClick?.();
      notification.close();
    };
  } catch {
    // Some mobile browsers only allow notifications from a service worker.
  }
}
