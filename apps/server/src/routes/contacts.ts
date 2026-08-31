import type { FastifyInstance } from 'fastify';
import {
  addContactSchema,
  ERROR_CODES,
  type ContactDTO,
} from '@jbzapp/shared';
import { prisma } from '../db.js';
import { auth } from '../auth/plugin.js';
import { badRequest, forbidden, notFound, parseBody } from '../lib/http.js';
import { normalizePhone } from '../lib/phone.js';
import { toPublicUser } from '../services/serialize.js';
import {
  getOrCreateDirect,
  loadConversationDTO,
} from '../services/conversation-service.js';
import { emitToUser } from '../realtime/hub.js';

export async function contactRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.requireAuth);

  /* ---------------- Liste des contacts ---------------- */
  app.get('/', async (req) => {
    const { userId } = auth(req);

    const [contacts, blocks] = await Promise.all([
      prisma.contact.findMany({
        where: { ownerId: userId },
        include: { target: true },
        orderBy: { alias: 'asc' },
      }),
      prisma.block.findMany({
        where: { blockerId: userId },
        select: { blockedId: true },
      }),
    ]);

    const blocked = new Set(blocks.map((b) => b.blockedId));

    return contacts.map<ContactDTO>((c) => ({
      id: c.id,
      alias: c.alias,
      user: toPublicUser(c.target),
      blocked: blocked.has(c.targetId),
    }));
  });

  /* ---------------- Verifier qu'un numero est inscrit ---------------- */
  app.get<{ Querystring: { phone?: string; region?: string } }>(
    '/lookup',
    async (req) => {
      const { phone, region } = req.query;
      if (!phone) throw badRequest(ERROR_CODES.VALIDATION, 'Parametre "phone" requis');

      const e164 = normalizePhone(phone, region);
      if (!e164) throw badRequest(ERROR_CODES.INVALID_PHONE, 'Numero invalide');

      const user = await prisma.user.findUnique({ where: { phone: e164 } });
      return {
        phone: e164,
        registered: user !== null,
        user: user ? toPublicUser(user) : null,
      };
    },
  );

  /* ---------------- Ajouter un contact ---------------- */
  app.post('/', async (req, reply) => {
    const { userId } = auth(req);
    const input = parseBody(addContactSchema, req.body);

    const e164 = normalizePhone(input.phone, input.region);
    if (!e164) throw badRequest(ERROR_CODES.INVALID_PHONE, 'Numero invalide');

    const target = await prisma.user.findUnique({ where: { phone: e164 } });
    if (!target) {
      throw badRequest(
        ERROR_CODES.USER_NOT_REGISTERED,
        "Ce numero n'a pas encore JBzapp. Invite-le a s'inscrire.",
      );
    }
    if (target.id === userId) {
      throw badRequest(ERROR_CODES.VALIDATION, 'Tu ne peux pas t\'ajouter toi-meme.');
    }

    const alias = input.alias?.trim() || target.name;

    const contact = await prisma.contact.upsert({
      where: { ownerId_targetId: { ownerId: userId, targetId: target.id } },
      create: { ownerId: userId, targetId: target.id, alias },
      update: { alias },
      include: { target: true },
    });

    // Ajouter un contact ouvre immediatement la conversation, comme WhatsApp.
    const conversationId = await getOrCreateDirect(userId, target.id);
    for (const memberId of [userId, target.id]) {
      loadConversationDTO(conversationId, memberId)
        .then((conv) => emitToUser(memberId, 'conversation:upsert', conv))
        .catch(() => {});
    }

    reply.status(201);
    return {
      contact: {
        id: contact.id,
        alias: contact.alias,
        user: toPublicUser(contact.target),
        blocked: false,
      } satisfies ContactDTO,
      conversationId,
    };
  });

  /* ---------------- Renommer un contact ---------------- */
  app.patch<{ Params: { id: string }; Body: { alias?: string } }>(
    '/:id',
    async (req) => {
      const { userId } = auth(req);
      const alias = req.body?.alias?.trim();
      if (!alias) throw badRequest(ERROR_CODES.VALIDATION, 'Alias requis');

      const contact = await prisma.contact.findUnique({
        where: { id: req.params.id },
        include: { target: true },
      });
      if (!contact) throw notFound('Contact introuvable');
      if (contact.ownerId !== userId) throw forbidden();

      const updated = await prisma.contact.update({
        where: { id: contact.id },
        data: { alias: alias.slice(0, 40) },
        include: { target: true },
      });
      return {
        id: updated.id,
        alias: updated.alias,
        user: toPublicUser(updated.target),
        blocked: false,
      } satisfies ContactDTO;
    },
  );

  /* ---------------- Supprimer un contact ---------------- */
  app.delete<{ Params: { id: string } }>('/:id', async (req) => {
    const { userId } = auth(req);
    const contact = await prisma.contact.findUnique({
      where: { id: req.params.id },
    });
    if (!contact) throw notFound('Contact introuvable');
    if (contact.ownerId !== userId) throw forbidden();

    await prisma.contact.delete({ where: { id: contact.id } });
    return { ok: true };
  });

  /* ---------------- Blocage ---------------- */
  app.post<{ Params: { id: string } }>('/:id/block', async (req) => {
    const { userId } = auth(req);
    const targetId = req.params.id; // id utilisateur, pas id contact
    if (targetId === userId) throw badRequest(ERROR_CODES.VALIDATION, 'Impossible');

    await prisma.block.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } },
      create: { blockerId: userId, blockedId: targetId },
      update: {},
    });
    return { ok: true, blocked: true };
  });

  app.delete<{ Params: { id: string } }>('/:id/block', async (req) => {
    const { userId } = auth(req);
    await prisma.block
      .delete({
        where: {
          blockerId_blockedId: { blockerId: userId, blockedId: req.params.id },
        },
      })
      .catch(() => {});
    return { ok: true, blocked: false };
  });
}
