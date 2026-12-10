export async function requestPushPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return await Notification.requestPermission();
}

export async function dispatchBrowserNotification(title: string, body: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    const iconUrl = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}pwa-192x192.png`;
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: iconUrl,
          badge: iconUrl,
          tag: `paysplitr-${Date.now()}`,
        });
        return true;
      }
    }
    new Notification(title, {
      body,
      icon: iconUrl,
    });
    return true;
  } catch {
    return false;
  }
}
