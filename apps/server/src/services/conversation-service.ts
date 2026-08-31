import { prisma } from '../db.js';
import { forbidden, notFound } from '../lib/http.js';
import {
  conversationInclude,
  toConversationDTO,
  type ConversationSource,
} from './serialize.js';
import type { ConversationDTO } from '@jbzapp/shared';

/** Cle stable d'un direct : les deux ids tries et joints. */
export function dmKeyFor(a: string, b: string): string {
  return [a, b].sort().join(':');
}

/** Recupere le direct entre deux utilisateurs, ou le cree. */
export async function getOrCreateDirect(
  meId: string,
  peerId: string,
): Promise<string> {
  if (meId === peerId) {
    throw forbidden('Impossible de creer une conversation avec soi-meme.');
  }

  const key = dmKeyFor(meId, peerId);
  const existing = await prisma.conversation.findUnique({
    where: { dmKey: key },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.conversation.create({
    data: {
      type: 'direct',
      dmKey: key,
      participants: {
        create: [{ userId: meId }, { userId: peerId }],
      },
    },
    select: { id: true },
  });
  return created.id;
}

/** Verifie que l'utilisateur fait partie de la conversation. */
export async function assertMember(conversationId: string, userId: string) {
  const participant = await prisma.participant.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!participant) throw notFound('Conversation introuvable');
  return participant;
}

/** Nombre de messages recus non lus par `userId`. */
export async function unreadCountFor(
  conversationId: string,
  userId: string,
  lastReadAt: Date | null,
): Promise<number> {
  return prisma.message.count({
    where: {
      conversationId,
      senderId: { not: userId },
      deletedAt: null,
      ...(lastReadAt ? { createdAt: { gt: lastReadAt } } : {}),
    },
  });
}

/** Charge une conversation deja serialisee pour un utilisateur donne. */
export async function loadConversationDTO(
  conversationId: string,
  viewerId: string,
): Promise<ConversationDTO> {
  const conv = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: conversationInclude,
  });
  if (!conv) throw notFound('Conversation introuvable');

  const me = conv.participants.find((p) => p.userId === viewerId);
  if (!me) throw notFound('Conversation introuvable');

  const unread = await unreadCountFor(conversationId, viewerId, me.lastReadAt);
  return toConversationDTO(conv as ConversationSource, viewerId, unread);
}

/** Ids des autres membres — sert au fan-out temps reel et au push. */
export async function memberIds(conversationId: string): Promise<string[]> {
  const rows = await prisma.participant.findMany({
    where: { conversationId },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

/** Vrai si l'un des deux a bloque l'autre. */
export async function isBlockedBetween(a: string, b: string): Promise<boolean> {
  const block = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
    select: { id: true },
  });
  return block !== null;
}
