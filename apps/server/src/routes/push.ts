import type { FastifyInstance } from 'fastify';
import { pushSubscribeSchema } from '@jbzapp/shared';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { auth } from '../auth/plugin.js';
import { parseBody } from '../lib/http.js';
import { pushEnabled } from '../services/push-service.js';

export async function pushRoutes(app: FastifyInstance) {
  /** Cle publique VAPID, necessaire au navigateur pour s'abonner. */
  app.get('/public-key', async () => ({
    enabled: pushEnabled(),
    publicKey: env.VAPID_PUBLIC_KEY ?? null,
  }));

  app.post('/subscribe', { preHandler: app.requireAuth }, async (req) => {
    const { userId } = auth(req);
    const sub = parseBody(pushSubscribeSchema, req.body);

    await prisma.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      create: {
        userId,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
      },
      // Un meme endpoint peut changer de proprietaire si l'appareil
      // est reutilise par un autre compte.
      update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    });

    return { ok: true };
  });

  app.post<{ Body: { endpoint?: string } }>(
    '/unsubscribe',
    { preHandler: app.requireAuth },
    async (req) => {
      const { userId } = auth(req);
      const endpoint = req.body?.endpoint;
      await prisma.pushSubscription
        .deleteMany({
          where: { userId, ...(endpoint ? { endpoint } : {}) },
        })
        .catch(() => {});
      return { ok: true };
    },
  );
}
