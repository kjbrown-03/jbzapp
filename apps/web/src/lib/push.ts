import { get, post } from './api';

export type PushState =
  | 'unsupported' // navigateur sans service worker / Push API
  | 'unavailable' // serveur sans cles VAPID
  | 'denied' // l'utilisateur a refuse
  | 'off'
  | 'on';

interface PublicKeyResponse {
  enabled: boolean;
  publicKey: string | null;
}

const supported = () =>
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

/**
 * La cle VAPID voyage en base64url : il faut la repasser en octets.
 * On renvoie l'ArrayBuffer lui-meme : `applicationServerKey` refuse un
 * `Uint8Array` generique depuis TypeScript 5.7.
 */
function decodeKey(base64url: string): ArrayBuffer {
  const padded = base64url.padEnd(
    base64url.length + ((4 - (base64url.length % 4)) % 4),
    '=',
  );
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return buffer;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return 'unsupported';
  const { enabled } = await get<PublicKeyResponse>('/push/public-key').catch(
    () => ({ enabled: false, publicKey: null }),
  );
  if (!enabled) return 'unavailable';
  if (Notification.permission === 'denied') return 'denied';
  return (await currentSubscription()) ? 'on' : 'off';
}

export async function enablePush(): Promise<PushState> {
  if (!supported()) return 'unsupported';

  const { enabled, publicKey } = await get<PublicKeyResponse>(
    '/push/public-key',
  );
  if (!enabled || !publicKey) return 'unavailable';

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeKey(publicKey),
    }));

  await post('/push/subscribe', sub.toJSON());
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  const sub = await currentSubscription();
  if (sub) {
    await post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  return 'off';
}
