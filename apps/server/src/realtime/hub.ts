import type { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '@jbzapp/shared';

export type IOServer = Server<ClientToServerEvents, ServerToClientEvents>;

/**
 * Point d'acces unique au serveur temps reel.
 *
 * Chaque utilisateur rejoint une room nommee `user:<id>` : emettre vers
 * un utilisateur touche donc tous ses appareils connectes d'un coup, ce
 * qui prepare le multi-device sans changer les appelants.
 */
let io: IOServer | null = null;

export function setIO(server: IOServer) {
  io = server;
}

export function userRoom(userId: string) {
  return `user:${userId}`;
}

export function emitToUser<E extends keyof ServerToClientEvents>(
  userId: string,
  event: E,
  ...args: Parameters<ServerToClientEvents[E]>
) {
  io?.to(userRoom(userId)).emit(event, ...args);
}

export function emitToUsers<E extends keyof ServerToClientEvents>(
  userIds: string[],
  event: E,
  ...args: Parameters<ServerToClientEvents[E]>
) {
  if (!io || userIds.length === 0) return;
  io.to(userIds.map(userRoom)).emit(event, ...args);
}

/** Vrai si l'utilisateur a au moins une socket ouverte. */
export async function isConnected(userId: string): Promise<boolean> {
  if (!io) return false;
  const sockets = await io.in(userRoom(userId)).fetchSockets();
  return sockets.length > 0;
}
