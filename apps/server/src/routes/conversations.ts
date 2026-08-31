import type { FastifyInstance } from 'fastify';
import {
  ERROR_CODES,
  MESSAGE_PAGE_SIZE,
  sendMessageSchema,
  type ConversationDTO,
} from '@jbzapp/shared';
import { prisma } from '../db.js';
import { auth } from '../auth/plugin.js';
import { badRequest, notFound, parseBody } from '../lib/http.js';
import {
  assertMember,
  getOrCreateDirect,
  loadConversationDTO,
  unreadCountFor,
} from '../services/conversation-service.js';
import {
  conversationInclude,
  toConversationDTO,
  toMessageDTO,
  type ConversationSource,
} from '../services/serialize.js';
import { createMessage, markRead } from '../services/message-service.js';

export async function conversationRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.requireAuth);

  /* ---------------- Liste des conversations ---------------- */
  app.get('/', async (req) => {
    const { userId } = auth(req);

    const rows = await prisma.conversation.findMany({
      where: { participants: { some: { userId } } },
      include: conversationInclude,
      orderBy: { updatedAt: 'desc' },
    });

    const list = await Promise.all(
      rows.map(async (conv) => {
        const me = conv.participants.find((p) => p.userId === userId);
        const unread = await unreadCountFor(
          conv.id,
          userId,
          me?.lastReadAt ?? null,
        );
        return toConversationDTO(conv as ConversationSource, userId, unread);
      }),
    );

    // Les conversations epinglees remontent, comme dans WhatsApp.
    return list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    }) satisfies ConversationDTO[];
  });

  /* ---------------- Ouvrir / creer un direct ---------------- */
  app.post<{ Body: { userId?: string } }>('/direct', async (req) => {
    const { userId } = auth(req);
    const peerId = req.body?.userId;
    if (!peerId) throw badRequest(ERROR_CODES.VALIDATION, '"userId" requis');

    const peer = await prisma.user.findUnique({ where: { id: peerId } });
    if (!peer) throw notFound('Utilisateur introuvable');

    const conversationId = await getOrCreateDirect(userId, peerId);
    return loadConversationDTO(conversationId, userId);
  });

  /* ---------------- Une conversation ---------------- */
  app.get<{ Params: { id: string } }>('/:id', async (req) => {
    const { userId } = auth(req);
    return loadConversationDTO(req.params.id, userId);
  });

  /* ---------------- Historique pagine ----------------
   * Pagination par curseur descendant : `before` = id du plus ancien
   * message deja charge. Les ULID etant tries chronologiquement, la
   * comparaison lexicale suffit.
   */
  app.get<{ Params: { id: string }; Querystring: { before?: string; limit?: string } }>(
    '/:id/messages',
    async (req) => {
      const { userId } = auth(req);
      await assertMember(req.params.id, userId);

      const limit = Math.min(
        Number(req.query.limit) || MESSAGE_PAGE_SIZE,
        100,
      );

      const messages = await prisma.message.findMany({
        where: {
          conversationId: req.params.id,
          ...(req.query.before ? { id: { lt: req.query.before } } : {}),
        },
        include: { receipts: true },
        orderBy: { id: 'desc' },
        take: limit + 1,
      });

      const hasMore = messages.length > limit;
      const page = hasMore ? messages.slice(0, limit) : messages;
      // `messages` est trie du plus recent au plus ancien : le curseur
      // suivant est donc le dernier element avant inversion.
      const oldestId = page[page.length - 1]?.id ?? null;

      return {
        // Renvoyes du plus ancien au plus recent : l'UI ajoute en bas.
        messages: [...page].reverse().map(toMessageDTO),
        hasMore,
        nextCursor: hasMore ? oldestId : null,
      };
    },
  );

  /* ---------------- Envoyer (repli HTTP du WebSocket) ---------------- */
  app.post<{ Params: { id: string } }>('/:id/messages', async (req, reply) => {
    const { userId } = auth(req);
    const input = parseBody(sendMessageSchema, {
      ...(req.body as object),
      conversationId: req.params.id,
    });
    const message = await createMessage(userId, input);
    reply.status(201);
    return message;
  });

  /* ---------------- Marquer comme lu ---------------- */
  app.post<{ Params: { id: string }; Body: { upTo?: string } }>(
    '/:id/read',
    async (req) => {
      const { userId } = auth(req);
      await markRead(userId, req.params.id, req.body?.upTo);
      return { ok: true };
    },
  );

  /* ---------------- Epingler / sourdine / archiver ---------------- */
  app.patch<{
    Params: { id: string };
    Body: { pinned?: boolean; archived?: boolean; muteHours?: number | null };
  }>('/:id/settings', async (req) => {
    const { userId } = auth(req);
    await assertMember(req.params.id, userId);
    const { pinned, archived, muteHours } = req.body ?? {};

    await prisma.participant.update({
      where: { conversationId_userId: { conversationId: req.params.id, userId } },
      data: {
        ...(typeof pinned === 'boolean' ? { pinned } : {}),
        ...(typeof archived === 'boolean' ? { archived } : {}),
        ...(muteHours === null
          ? { mutedUntil: null }
          : typeof muteHours === 'number'
            ? {
                mutedUntil: new Date(
                  Date.now() + muteHours * 3_600_000,
                ),
              }
            : {}),
      },
    });

    return loadConversationDTO(req.params.id, userId);
  });
}
