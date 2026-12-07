import { getAuthHeaders } from './apiService';
import { getActiveAppIcon } from '../utils/dynamicFavicon';

export type WatchVibrationProfile = 'standard' | 'urgent' | 'gentle';

export interface SmartwatchPreferences {
  smartwatchSyncEnabled: boolean;
  compactWatchFormat: boolean;
  mirrorWhenAppOpen: boolean;
  vibrationProfile: WatchVibrationProfile;
}

const SMARTWATCH_PREFS_STORAGE_KEY = 'jti_smartwatch_notif_prefs';

export const DEFAULT_SMARTWATCH_PREFS: SmartwatchPreferences = {
  smartwatchSyncEnabled: true,
  compactWatchFormat: true,
  mirrorWhenAppOpen: true,
  vibrationProfile: 'standard',
};

export function getSmartwatchPreferences(): SmartwatchPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_SMARTWATCH_PREFS };
  try {
    const raw = localStorage.getItem(SMARTWATCH_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SMARTWATCH_PREFS };
    const parsed = JSON.parse(raw);
    return {
      smartwatchSyncEnabled: parsed.smartwatchSyncEnabled !== false,
      compactWatchFormat: parsed.compactWatchFormat !== false,
      mirrorWhenAppOpen: parsed.mirrorWhenAppOpen !== false,
      vibrationProfile:
        parsed.vibrationProfile === 'urgent' || parsed.vibrationProfile === 'gentle'
          ? parsed.vibrationProfile
          : 'standard',
    };
  } catch {
    return { ...DEFAULT_SMARTWATCH_PREFS };
  }
}

export function saveSmartwatchPreferencesLocal(prefs: Partial<SmartwatchPreferences>): SmartwatchPreferences {
  const merged: SmartwatchPreferences = {
    ...getSmartwatchPreferences(),
    ...prefs,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(SMARTWATCH_PREFS_STORAGE_KEY, JSON.stringify(merged));
    } catch {}
  }
  return merged;
}

export function getWatchVibrationPattern(
  profile: WatchVibrationProfile = 'standard',
  isUrgent = false
): number[] {
  if (profile === 'urgent' || isUrgent) {
    return [260, 90, 260, 90, 320];
  }
  if (profile === 'gentle') {
    return [120, 60, 120];
  }
  return [200, 100, 200];
}

function truncateText(text: string, maxLen: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, Math.max(0, maxLen - 1)).trimEnd() + '…';
}

export function formatWatchNotificationContent(params: {
  title: string;
  body: string;
  projectName?: string;
  compact?: boolean;
}): { title: string; body: string } {
  const { title, body, projectName, compact = true } = params;
  const cleanTitle = (title || 'Smart Cleaning Operations').replace(/\s+/g, ' ').trim();
  const cleanBody = (body || 'Pemberitahuan operasional baru').replace(/\s+/g, ' ').trim();

  if (!compact) {
    return {
      title: cleanTitle,
      body: projectName ? `[${projectName}] ${cleanBody}` : cleanBody,
    };
  }

  // Layar smartwatch (38mm-47mm) optimal menampilkan judul ~42 karakter & isi ~130 karakter
  const formattedTitle = truncateText(cleanTitle, 44);
  const bodyPrefix = projectName ? `${truncateText(projectName, 18)} • ` : '';
  const formattedBody = truncateText(`${bodyPrefix}${cleanBody}`, 136);

  return {
    title: formattedTitle,
    body: formattedBody,
  };
}

export interface WatchNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  icon?: string;
  badge?: string;
  projectName?: string;
  isUrgent?: boolean;
  requireInteraction?: boolean;
  renotify?: boolean;
  onClick?: () => void;
}

/**
 * Menampilkan notifikasi OS melalui ServiceWorkerRegistration.showNotification()
 * agar otomatis di-mirror ke seluruh jenis smartwatch lintas OS
 * (Wear OS, Apple watchOS, Samsung Tizen/OneUI, Huawei HarmonyOS, Zepp OS, Garmin, Fitbit).
 */
export async function showWatchFriendlyNotification(
  payload: WatchNotificationPayload
): Promise<{ delivered: boolean; channel: 'service-worker' | 'window-notification' | 'none' }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { delivered: false, channel: 'none' };
  }
  if (Notification.permission !== 'granted') {
    return { delivered: false, channel: 'none' };
  }

  const prefs = getSmartwatchPreferences();
  const formatted = formatWatchNotificationContent({
    title: payload.title,
    body: payload.body,
    projectName: payload.projectName,
    compact: prefs.compactWatchFormat,
  });

  const iconUrl = payload.icon || getActiveAppIcon() || '/icons/icon-192.png';
  const badgeUrl = payload.badge || '/icons/badge-72.png';
  const tag = payload.tag || `sco-watch-${Date.now()}`;
  const vibratePattern = getWatchVibrationPattern(prefs.vibrationProfile, Boolean(payload.isUrgent));
  const targetUrl = payload.url || '/?tab=dashboard';

  // 1. Utamakan Service Worker showNotification (Wajib di Android Chrome, Samsung, Edge, & iOS Safari PWA)
  if ('serviceWorker' in navigator) {
    try {
      const reg = await Promise.race<ServiceWorkerRegistration | null>([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);

      if (reg && typeof reg.showNotification === 'function') {
        const fullOptions: NotificationOptions & Record<string, any> = {
          body: formatted.body,
          icon: iconUrl,
          badge: badgeUrl,
          tag,
          renotify: payload.renotify !== false,
          silent: false, // Wajib false agar smartwatch bergetar & menyala
          requireInteraction: payload.requireInteraction !== false,
          vibrate: vibratePattern,
          timestamp: Date.now(),
          data: { url: targetUrl },
          actions: [
            { action: 'open', title: 'Buka' },
            { action: 'close', title: 'Tutup' },
          ],
        };

        try {
          await reg.showNotification(formatted.title, fullOptions);
          return { delivered: true, channel: 'service-worker' };
        } catch {
          // Fallback aman untuk iOS Safari / OS ketat yang menolak actions/vibrate tertentu
          await reg.showNotification(formatted.title, {
            body: formatted.body,
            icon: iconUrl,
            badge: badgeUrl,
            tag,
            data: { url: targetUrl },
          });
          return { delivered: true, channel: 'service-worker' };
        }
      }
    } catch {
      // Lanjut ke fallback desktop Notification API
    }
  }

  // 2. Fallback untuk desktop / preview tanpa Service Worker aktif
  try {
    const notif = new Notification(formatted.title, {
      body: formatted.body,
      icon: iconUrl,
      tag,
      silent: false,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {}
      if (payload.onClick) {
        payload.onClick();
      }
      notif.close();
    };
    return { delivered: true, channel: 'window-notification' };
  } catch {
    return { delivered: false, channel: 'none' };
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export interface PushStatus {
  isSupported: boolean;
  permission: NotificationPermission;
  isSubscribed: boolean;
  isIOSWithoutPWA: boolean;
}

export async function checkPushSupport(): Promise<PushStatus> {
  if (typeof window === 'undefined') {
    return {
      isSupported: false,
      permission: 'default',
      isSubscribed: false,
      isIOSWithoutPWA: false,
    };
  }

  const isIOS =
    /iphone|ipad|ipod/.test(navigator.userAgent.toLowerCase()) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as any).standalone === true;

  // On iOS, Web Push is ONLY supported in iOS 16.4+ after being added to Home Screen (PWA mode)
  const isIOSWithoutPWA = isIOS && !isStandalone;

  const isSupported =
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  if (!isSupported) {
    return {
      isSupported: false,
      permission: 'Notification' in window ? Notification.permission : 'default',
      isSubscribed: false,
      isIOSWithoutPWA,
    };
  }

  const permission = Notification.permission;
  let isSubscribed = false;

  try {
    const reg = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (reg) {
      const sub = await reg.pushManager.getSubscription();
      isSubscribed = Boolean(sub);
    }
  } catch {}

  return {
    isSupported: true,
    permission,
    isSubscribed,
    isIOSWithoutPWA,
  };
}

export async function subscribeToWebPush(options?: {
  userId?: string;
  projectId?: string;
}): Promise<{ success: boolean; error?: string; reason?: 'denied' | 'unsupported' | 'ios_pwa_required' | 'network' }> {
  const status = await checkPushSupport();

  if (status.isIOSWithoutPWA) {
    return {
      success: false,
      error: 'Untuk iPhone/iPad & Apple Watch, silakan Tambahkan ke Layar Utama terlebih dahulu agar Web Push aktif.',
      reason: 'ios_pwa_required',
    };
  }

  if (!status.isSupported) {
    return {
      success: false,
      error: 'Peramban web ini belum mendukung Web Push Notifications.',
      reason: 'unsupported',
    };
  }

  // 1. Request permission
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      success: false,
      error: 'Izin notifikasi ditolak. Buka pengaturan izin situs di browser Anda untuk mengizinkan notifikasi.',
      reason: 'denied',
    };
  }

  try {
    // 2. Fetch server VAPID public key
    const keyRes = await fetch('/api/push/vapid-public-key');
    if (!keyRes.ok) {
      throw new Error('Gagal mengambil kunci VAPID publik dari server');
    }
    const { publicKey } = await keyRes.json();
    if (!publicKey) {
      throw new Error('Kunci publik VAPID kosong');
    }

    const applicationServerKey = urlBase64ToUint8Array(publicKey);

    // 3. Register or retrieve push subscription
    const reg = await navigator.serviceWorker.ready;
    let subscription = await reg.pushManager.getSubscription();

    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }

    // 4. Send subscription to server
    const subJson = subscription.toJSON();
    const saveRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        endpoint: subscription.endpoint,
        keys: subJson.keys,
        userAgent: navigator.userAgent,
        projectId: options?.projectId,
        userId: options?.userId,
      }),
    });

    if (!saveRes.ok) {
      throw new Error('Gagal menyimpan langganan notifikasi ke basis data server');
    }

    return { success: true };
  } catch (err: any) {
    console.error('[WebPush] Subscription error:', err);
    return {
      success: false,
      error: err?.message || 'Terjadi kesalahan saat mengaktifkan notifikasi push.',
      reason: 'network',
    };
  }
}

export async function unsubscribeFromWebPush(): Promise<{ success: boolean; error?: string }> {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();

        // Inform server
        await fetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({ endpoint }),
        }).catch(() => {});
      }
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Gagal membatalkan langganan notifikasi' };
  }
}

export async function triggerTestPushNotification(options?: {
  mode?: 'standard' | 'smartwatch';
  vibrationProfile?: WatchVibrationProfile;
  projectName?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        mode: options?.mode || 'standard',
        vibrationProfile: options?.vibrationProfile || getSmartwatchPreferences().vibrationProfile,
        projectName: options?.projectName,
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Server menolak pengiriman notifikasi uji');
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Gagal mengirim notifikasi uji' };
  }
}

export async function triggerSmartwatchTestNotification(projectName?: string): Promise<{
  success: boolean;
  message: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      success: false,
      message: 'Peramban ini tidak mendukung Notification API.',
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return {
      success: false,
      message: 'Izin notifikasi belum diberikan. Izinkan notifikasi browser agar smartwatch dapat menerima peringatan.',
    };
  }

  const prefs = getSmartwatchPreferences();
  const status = await checkPushSupport();

  if (status.isSubscribed) {
    const pushRes = await triggerTestPushNotification({
      mode: 'smartwatch',
      vibrationProfile: prefs.vibrationProfile,
      projectName,
    });
    if (pushRes.success) {
      return {
        success: true,
        message: 'Sinyal Uji Smartwatch (High-Urgency Web Push) telah dikirim! Periksa getaran dan tampilan di jam tangan Anda.',
      };
    }
  }

  // Fallback langsung via Service Worker OS Notification Channel
  const localRes = await showWatchFriendlyNotification({
    title: 'Uji Smartwatch JTI Smart',
    body: `Notifikasi siap dibaca di smartwatch (${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB).`,
    projectName,
    tag: `watch-test-${Date.now()}`,
    isUrgent: prefs.vibrationProfile === 'urgent',
    url: '/?tab=settings',
  });

  if (localRes.delivered) {
    return {
      success: true,
      message:
        localRes.channel === 'service-worker'
          ? 'Notifikasi uji dikirim melalui kanal OS Service Worker untuk di-mirror ke smartwatch Anda.'
          : 'Notifikasi uji dikirim melalui kanal OS Notification.',
    };
  }

  return {
    success: false,
    message: 'Gagal memunculkan notifikasi uji di perangkat ini. Pastikan izin notifikasi & PWA aktif.',
  };
}

