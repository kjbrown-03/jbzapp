import type { FastifyInstance } from 'fastify';
import { updateProfileSchema } from '@jbzapp/shared';
import { prisma } from '../db.js';
import { auth } from '../auth/plugin.js';
import { notFound, parseBody } from '../lib/http.js';
import { toPublicUser } from '../services/serialize.js';

export async function userRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.requireAuth);

  /* ---------------- Mettre a jour son profil ---------------- */
  app.patch('/me', async (req) => {
    const { userId } = auth(req);
    const input = parseBody(updateProfileSchema, req.body);

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.about !== undefined ? { about: input.about } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
      },
    });
    return toPublicUser(user);
  });

  /* ---------------- Profil public d'un utilisateur ---------------- */
  app.get<{ Params: { id: string } }>('/:id', async (req) => {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw notFound('Utilisateur introuvable');
    return toPublicUser(user);
  });

  /* ---------------- Appareils lies ---------------- */
  app.get('/me/devices', async (req) => {
    const { userId, deviceId } = auth(req);
    const devices = await prisma.device.findMany({
      where: { userId },
      orderBy: { lastActiveAt: 'desc' },
      select: {
        id: true,
        name: true,
        platform: true,
        lastActiveAt: true,
        createdAt: true,
      },
    });
    return devices.map((d) => ({
      ...d,
      lastActiveAt: d.lastActiveAt.toISOString(),
      createdAt: d.createdAt.toISOString(),
      current: d.id === deviceId,
    }));
  });

  /* ---------------- Deconnecter un appareil ---------------- */
  app.delete<{ Params: { id: string } }>('/me/devices/:id', async (req) => {
    const { userId } = auth(req);
    await prisma.device
      .deleteMany({ where: { id: req.params.id, userId } })
      .catch(() => {});
    return { ok: true };
  });
}
