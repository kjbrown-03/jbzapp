import { ulid } from 'ulid';
import type { MessageDTO, SendMessageInput } from '@jbzapp/shared';
import { prisma } from '../db.js';
import { forbidden } from '../lib/http.js';
import { emitToUser, emitToUsers, isConnected } from '../realtime/hub.js';
import {
  assertMember,
  isBlockedBetween,
  loadConversationDTO,
  memberIds,
} from './conversation-service.js';
import { toMessageDTO } from './serialize.js';
import { notifyNewMessage } from './push-service.js';

/**
 * Cree un message et le diffuse.
 *
 * Idempotent : deux appels avec le meme `clientId` sur la meme
 * conversation renvoient le message deja cree, ce qui rend les renvois
 * apres coupure reseau totalement surs.
 */
export async function createMessage(
  senderId: string,
  input: SendMessageInput,
): Promise<MessageDTO> {
  await assertMember(input.conversationId, senderId);

  const existing = await prisma.message.findUnique({
    where: {
      conversationId_clientId: {
        conversationId: input.conversationId,
        clientId: input.clientId,
      },
    },
    include: { receipts: true },
  });
  if (existing) return toMessageDTO(existing);

  const members = await memberIds(input.conversationId);
  const recipients = members.filter((id) => id !== senderId);

  // Sur un direct, un blocage dans un sens ou l'autre coupe l'envoi.
  const peer = recipients[0];
  if (recipients.length === 1 && peer && (await isBlockedBetween(senderId, peer))) {
    throw forbidden("Vous ne pouvez pas envoyer de message a ce contact.");
  }

  const now = new Date();
  const message = await prisma.message.create({
    data: {
      id: ulid(),
      conversationId: input.conversationId,
      senderId,
      type: input.type,
      body: input.body ?? null,
      meta: input.meta ? JSON.stringify(input.meta) : null,
      replyToId: input.replyToId ?? null,
      clientId: input.clientId,
      createdAt: now,
      receipts: {
        create: recipients.map((userId) => ({ userId })),
      },
    },
    include: { receipts: true },
  });

  await prisma.conversation.update({
    where: { id: input.conversationId },
    data: { updatedAt: now },
  });

  const dto = toMessageDTO(message);

  // Diffusion temps reel a tous les membres, expediteur inclus
  // (ses autres appareils doivent voir le message apparaitre).
  emitToUsers(members, 'message:new', dto);

  // Chaque membre voit sa liste de conversations se reordonner.
  for (const userId of members) {
    loadConversationDTO(input.conversationId, userId)
      .then((conv) => emitToUser(userId, 'conversation:upsert', conv))
      .catch(() => {});
  }

  // Accuse de reception immediat pour les destinataires en ligne.
  await markDelivered(dto, recipients);

  // Push uniquement pour ceux qui n'ont aucune socket ouverte.
  for (const userId of recipients) {
    isConnected(userId)
      .then((online) => {
        if (!online) return notifyNewMessage(userId, dto);
      })
      .catch(() => {});
  }

  return dto;
}

/** Passe le message en "recu" (double coche grise) pour les destinataires en ligne. */
async function markDelivered(message: MessageDTO, recipients: string[]) {
  const now = new Date();
  const online: string[] = [];

  for (const userId of recipients) {
    if (await isConnected(userId)) online.push(userId);
  }
  if (online.length === 0) return;

  await prisma.receipt.updateMany({
    where: { messageId: message.id, userId: { in: online }, deliveredAt: null },
    data: { deliveredAt: now },
  });

  for (const userId of online) {
    emitToUser(message.senderId, 'receipt:update', {
      conversationId: message.conversationId,
      messageIds: [message.id],
      userId,
      deliveredAt: now.toISOString(),
      readAt: null,
    });
  }
}

/**
 * Marque comme lus tous les messages recus jusqu'a `upTo`.
 * Notifie chaque expediteur concerne (double coche bleue).
 */
export async function markRead(
  userId: string,
  conversationId: string,
  upTo?: string,
): Promise<void> {
  await assertMember(conversationId, userId);
  const now = new Date();
  const limit = upTo ? new Date(upTo) : now;

  const pending = await prisma.message.findMany({
    where: {
      conversationId,
      senderId: { not: userId },
      createdAt: { lte: limit },
      receipts: { some: { userId, readAt: null } },
    },
    select: { id: true, senderId: true },
  });

  await prisma.participant.update({
    where: { conversationId_userId: { conversationId, userId } },
    data: { lastReadAt: limit },
  });

  if (pending.length === 0) return;

  await prisma.receipt.updateMany({
    where: { userId, messageId: { in: pending.map((m) => m.id) } },
    data: { readAt: now, deliveredAt: now },
  });

  // Un evenement par expediteur, avec la liste de ses messages lus.
  const bySender = new Map<string, string[]>();
  for (const m of pending) {
    const list = bySender.get(m.senderId) ?? [];
    list.push(m.id);
    bySender.set(m.senderId, list);
  }

  for (const [senderId, messageIds] of bySender) {
    emitToUser(senderId, 'receipt:update', {
      conversationId,
      messageIds,
      userId,
      deliveredAt: now.toISOString(),
      readAt: now.toISOString(),
    });
  }

  const conv = await loadConversationDTO(conversationId, userId);
  emitToUser(userId, 'conversation:upsert', conv);
}
