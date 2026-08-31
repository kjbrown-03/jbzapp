import { Server } from 'socket.io';
import type { FastifyInstance } from 'fastify';
import {
  markReadSchema,
  sendMessageSchema,
  typingSchema,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@jbzapp/shared';
import { env } from '../env.js';
import { prisma } from '../db.js';
import { verifyAccessToken } from '../auth/tokens.js';
import { createMessage, markRead } from '../services/message-service.js';
import { emitToUsers, setIO, userRoom, type IOServer } from './hub.js';

interface SocketData {
  userId: string;
  deviceId: string;
}

/** Ids des personnes a qui la presence de `userId` est visible. */
async function presenceAudience(userId: string): Promise<string[]> {
  const [watchers, conversations] = await Promise.all([
    prisma.contact.findMany({
      where: { targetId: userId },
      select: { ownerId: true },
    }),
    prisma.participant.findMany({
      where: { conversation: { participants: { some: { userId } } } },
      select: { userId: true },
    }),
  ]);

  const ids = new Set<string>();
  for (const w of watchers) ids.add(w.ownerId);
  for (const p of conversations) ids.add(p.userId);
  ids.delete(userId);
  return [...ids];
}

export function attachRealtime(app: FastifyInstance): IOServer {
  const io: IOServer = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(app.server, {
    cors: {
      // Meme decoupage que le CORS Fastify : WEB_ORIGIN accepte une liste.
      origin: env.WEB_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
    },
    path: '/socket.io',
  });

  setIO(io);

  // --- Authentification de la poignee de main ------------------------
  io.use((socket, next) => {
    const token =
      (socket.handshake.auth?.token as string | undefined) ??
      (socket.handshake.query?.token as string | undefined);
    const payload = token ? verifyAccessToken(token) : null;
    if (!payload) return next(new Error('UNAUTHORIZED'));
    socket.data.userId = payload.sub;
    socket.data.deviceId = payload.did;
    next();
  });

  io.on('connection', (socket) => {
    const { userId, deviceId } = socket.data;
    // L'adaptateur en memoire rejoint la room immediatement.
    void socket.join(userRoom(userId));

    /*
     * Les ecouteurs sont poses AVANT tout `await`.
     *
     * Socket.IO ne met pas en file les evenements qui n'ont pas encore
     * d'ecouteur : ils sont perdus, sans accuse ni erreur. Or le client
     * rejoue sa file d'attente des l'evenement `connect`. Enregistrer
     * les ecouteurs apres les ecritures de presence ouvrait donc une
     * fenetre de quelques dizaines de millisecondes pendant laquelle un
     * message envoye juste apres une reconnexion disparaissait.
     */

    // --- Envoi d'un message ------------------------------------------
    socket.on('message:send', async (raw, ack) => {
      const parsed = sendMessageSchema.safeParse(raw);
      if (!parsed.success) {
        return ack?.({ ok: false, error: 'Payload invalide' });
      }
      try {
        const message = await createMessage(userId, parsed.data);
        ack?.({ ok: true, data: message });
      } catch (err) {
        app.log.error(err);
        ack?.({
          ok: false,
          error: err instanceof Error ? err.message : 'Envoi impossible',
        });
      }
    });

    // --- Accuses de lecture -------------------------------------------
    socket.on('message:read', async (raw, ack) => {
      const parsed = markReadSchema.safeParse(raw);
      if (!parsed.success) return ack?.({ ok: false, error: 'Payload invalide' });
      try {
        await markRead(userId, parsed.data.conversationId, parsed.data.upTo);
        ack?.({ ok: true, data: { ok: true } });
      } catch (err) {
        ack?.({
          ok: false,
          error: err instanceof Error ? err.message : 'Echec',
        });
      }
    });

    // --- Indicateur de saisie ------------------------------------------
    socket.on('typing', async (raw) => {
      const parsed = typingSchema.safeParse(raw);
      if (!parsed.success) return;
      const members = await prisma.participant.findMany({
        where: { conversationId: parsed.data.conversationId },
        select: { userId: true },
      });
      const others = members
        .map((m) => m.userId)
        .filter((id) => id !== userId);
      emitToUsers(others, 'typing', {
        conversationId: parsed.data.conversationId,
        userId,
        state: parsed.data.state,
      });
    });

    // --- Presence et rattrapage, une fois les ecouteurs en place ------
    void (async () => {
      await prisma.user.update({
        where: { id: userId },
        data: { isOnline: true, lastSeenAt: new Date() },
      });
      await prisma.device
        .update({ where: { id: deviceId }, data: { lastActiveAt: new Date() } })
        .catch(() => {});

      emitToUsers(await presenceAudience(userId), 'presence', {
        userId,
        isOnline: true,
        lastSeenAt: new Date().toISOString(),
      });

      // Messages recus pendant l'absence : ils passent en "recu".
      await flushPendingDeliveries(userId);
    })().catch((err) => app.log.error(err));

    // --- Deconnexion ---------------------------------------------------
    socket.on('disconnect', async () => {
      const remaining = await io.in(userRoom(userId)).fetchSockets();
      if (remaining.length > 0) return; // un autre appareil reste connecte

      const lastSeenAt = new Date();
      await prisma.user
        .update({ where: { id: userId }, data: { isOnline: false, lastSeenAt } })
        .catch(() => {});
      emitToUsers(await presenceAudience(userId), 'presence', {
        userId,
        isOnline: false,
        lastSeenAt: lastSeenAt.toISOString(),
      });
    });
  });

  return io;
}

/**
 * A la reconnexion, tout ce qui a ete envoye pendant l'absence passe en
 * "recu" et les expediteurs voient leurs coches se mettre a jour.
 */
async function flushPendingDeliveries(userId: string) {
  const pending = await prisma.receipt.findMany({
    where: { userId, deliveredAt: null },
    include: { message: { select: { id: true, senderId: true, conversationId: true } } },
    take: 500,
  });
  if (pending.length === 0) return;

  const now = new Date();
  await prisma.receipt.updateMany({
    where: { id: { in: pending.map((r) => r.id) } },
    data: { deliveredAt: now },
  });

  // Groupe par (expediteur, conversation) : un expediteur peut avoir
  // des messages en attente dans plusieurs conversations.
  const groups = new Map<
    string,
    { senderId: string; conversationId: string; ids: string[] }
  >();
  for (const r of pending) {
    const key = `${r.message.senderId}|${r.message.conversationId}`;
    const entry = groups.get(key) ?? {
      senderId: r.message.senderId,
      conversationId: r.message.conversationId,
      ids: [],
    };
    entry.ids.push(r.message.id);
    groups.set(key, entry);
  }

  for (const entry of groups.values()) {
    emitToUsers([entry.senderId], 'receipt:update', {
      conversationId: entry.conversationId,
      messageIds: entry.ids,
      userId,
      deliveredAt: now.toISOString(),
      readAt: null,
    });
  }
}
