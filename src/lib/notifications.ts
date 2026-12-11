export type PushNotificationStatus =
  | 'granted'
  | 'default'
  | 'denied'
  | 'ios-needs-install'
  | 'unsupported';

export interface PushNotificationOptions {
  tag?: string;
  groupId?: string;
  tab?: 'overview' | 'expenses' | 'analytics' | 'chat' | 'members';
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

export function getPushNotificationStatus(): PushNotificationStatus {
  if (typeof window === 'undefined') return 'unsupported';
  if (!('Notification' in window)) {
    if (isIosDevice() && !isStandalonePwa()) {
      return 'ios-needs-install';
    }
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestPushPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing && (existing.active || existing.waiting || existing.installing)) {
      if (existing.active) return existing;
    }
    // Wait briefly for SW ready (iOS standalone PWA requires active SW registration)
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    return ready || existing || null;
  } catch {
    return null;
  }
}

export async function dispatchBrowserNotification(
  title: string,
  body: string,
  options?: PushNotificationOptions
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    const baseUrl = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
    const iconUrl = `${baseUrl}pwa-192x192.png`;
    const tag = options?.tag || `paysplitr-${Date.now()}`;
    const data = {
      groupId: options?.groupId || null,
      tab: options?.tab || null,
      url: baseUrl,
    };

    const reg = await getActiveServiceWorkerRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, {
        body,
        icon: iconUrl,
        badge: iconUrl,
        tag,
        data,
        silent: false,
      });
      return true;
    }

    const notif = new Notification(title, {
      body,
      icon: iconUrl,
      tag,
      data,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}
