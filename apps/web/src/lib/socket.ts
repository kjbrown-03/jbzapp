import { io, type Socket } from 'socket.io-client';
import type {
  AckResult,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@jbzapp/shared';
import { get, loadSession } from './api';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: AppSocket | null = null;
let refreshing = false;

/**
 * Socket unique pour toute l'application.
 *
 * `auth` est une fonction : elle est rejouee a chaque reconnexion, donc
 * un token fraichement rafraichi est repris automatiquement.
 */
export function getSocket(): AppSocket {
  if (socket) return socket;

  socket = io({
    path: '/socket.io',
    autoConnect: false,
    transports: ['websocket', 'polling'],
    auth: (cb) => cb({ token: loadSession()?.accessToken ?? '' }),
  });

  socket.on('connect_error', (err) => {
    // Le serveur refuse la poignee de main : le token d'acces a expire.
    // Un appel API quelconque declenche la rotation dans api.ts.
    if (err.message !== 'UNAUTHORIZED' || refreshing) return;
    refreshing = true;
    get('/auth/me')
      .catch(() => {})
      .finally(() => {
        refreshing = false;
        socket?.connect();
      });
  });

  return socket;
}

export function connectSocket(): AppSocket {
  const s = getSocket();
  if (!s.connected) s.connect();
  return s;
}

export function disconnectSocket() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}

/**
 * Emission avec accuse et delai maximal : sans cela une socket "connectee"
 * mais muette (tunnel mort) laisserait le message en attente pour toujours.
 */
export function emitAck<T>(
  emit: (ack: (res: AckResult<T>) => void) => void,
  timeoutMs = 8000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('TIMEOUT'));
    }, timeoutMs);

    emit((res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (res.ok) resolve(res.data);
      else reject(new Error(res.error));
    });
  });
}
