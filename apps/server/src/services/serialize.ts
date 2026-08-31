import type {
  ConversationDTO,
  ConversationType,
  MessageDTO,
  MessageType,
  PublicUser,
} from '@jbzapp/shared';
import type { Message, Participant, Receipt, User } from '@prisma/client';

export function toPublicUser(u: User): PublicUser {
  return {
    id: u.id,
    phone: u.phone,
    name: u.name,
    about: u.about,
    avatarUrl: u.avatarUrl,
    isOnline: u.isOnline,
    lastSeenAt: u.lastSeenAt.toISOString(),
  };
}

type MessageWithReceipts = Message & { receipts: Receipt[] };

export function toMessageDTO(m: MessageWithReceipts): MessageDTO {
  return {
    id: m.id,
    clientId: m.clientId,
    conversationId: m.conversationId,
    senderId: m.senderId,
    type: m.type as MessageType,
    // Un message supprime pour tout le monde ne renvoie plus son contenu.
    body: m.deletedAt ? null : m.body,
    meta: m.meta ? (JSON.parse(m.meta) as Record<string, unknown>) : null,
    replyToId: m.replyToId,
    createdAt: m.createdAt.toISOString(),
    editedAt: m.editedAt?.toISOString() ?? null,
    deletedAt: m.deletedAt?.toISOString() ?? null,
    receipts: m.receipts.map((r) => ({
      userId: r.userId,
      deliveredAt: r.deliveredAt?.toISOString() ?? null,
      readAt: r.readAt?.toISOString() ?? null,
    })),
  };
}

export interface ConversationSource {
  id: string;
  type: string;
  title: string | null;
  iconUrl: string | null;
  updatedAt: Date;
  participants: (Participant & { user: User })[];
  messages: MessageWithReceipts[];
}

/**
 * Le DTO est calcule du point de vue de `viewerId` : un direct emprunte
 * le nom et l'avatar de l'interlocuteur, exactement comme WhatsApp.
 */
export function toConversationDTO(
  conv: ConversationSource,
  viewerId: string,
  unreadCount: number,
): ConversationDTO {
  const me = conv.participants.find((p) => p.userId === viewerId);
  const others = conv.participants.filter((p) => p.userId !== viewerId);
  const peer = others[0]?.user;
  const last = conv.messages[0];

  return {
    id: conv.id,
    type: conv.type as ConversationType,
    title: conv.type === 'direct' ? (peer?.name ?? 'Inconnu') : conv.title,
    iconUrl: conv.type === 'direct' ? (peer?.avatarUrl ?? null) : conv.iconUrl,
    members: conv.participants.map((p) => toPublicUser(p.user)),
    lastMessage: last ? toMessageDTO(last) : null,
    unreadCount,
    muted: me?.mutedUntil ? me.mutedUntil > new Date() : false,
    pinned: me?.pinned ?? false,
    archived: me?.archived ?? false,
    updatedAt: conv.updatedAt.toISOString(),
  };
}

/** Inclusions Prisma partagees par toutes les requetes de conversation. */
export const conversationInclude = {
  participants: { include: { user: true } },
  messages: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    include: { receipts: true },
  },
} as const;
