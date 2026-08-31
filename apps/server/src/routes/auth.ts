import type { FastifyInstance } from 'fastify';
import {
  ERROR_CODES,
  refreshSchema,
  requestOtpSchema,
  verifyOtpSchema,
  type AuthSession,
} from '@jbzapp/shared';
import { prisma } from '../db.js';
import { auth } from '../auth/plugin.js';
import { issueRefreshToken, signAccessToken } from '../auth/tokens.js';
import { hashToken } from '../lib/crypto.js';
import { badRequest, parseBody, unauthorized } from '../lib/http.js';
import { normalizePhone } from '../lib/phone.js';
import { consumeOtp, issueOtp } from '../services/otp-service.js';
import { toPublicUser } from '../services/serialize.js';

export async function authRoutes(app: FastifyInstance) {
  /* ---------------- Demande de code ---------------- */
  app.post('/request-otp', async (req) => {
    const { phone, region } = parseBody(requestOtpSchema, req.body);
    const e164 = normalizePhone(phone, region);
    if (!e164) {
      throw badRequest(
        ERROR_CODES.INVALID_PHONE,
        "Numero invalide. Utilise le format international, ex: +2250700000000",
      );
    }

    const result = await issueOtp(e164);
    const known = await prisma.user.findUnique({
      where: { phone: e164 },
      select: { name: true },
    });

    return {
      phone: e164,
      channel: result.channel,
      expiresAt: result.expiresAt.toISOString(),
      /** Le front sait ainsi s'il doit demander un nom. */
      isNewUser: known === null,
      ...(result.devCode ? { devCode: result.devCode } : {}),
    };
  });

  /* ---------------- Verification + session ---------------- */
  app.post('/verify-otp', async (req) => {
    const input = parseBody(verifyOtpSchema, req.body);
    const e164 = normalizePhone(input.phone, input.region);
    if (!e164) throw badRequest(ERROR_CODES.INVALID_PHONE, 'Numero invalide');

    await consumeOtp(e164, input.code);

    let user = await prisma.user.findUnique({ where: { phone: e164 } });

    if (!user) {
      if (!input.name) {
        throw badRequest(
          ERROR_CODES.NAME_REQUIRED,
          'Premiere connexion : indique ton nom.',
        );
      }
      user = await prisma.user.create({
        data: { phone: e164, name: input.name },
      });
    } else if (input.name && input.name !== user.name) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { name: input.name },
      });
    }

    const refresh = issueRefreshToken();
    const device = await prisma.device.create({
      data: {
        userId: user.id,
        name: input.deviceName?.slice(0, 60) || 'Navigateur',
        platform: 'web',
        refreshHash: refresh.hash,
        expiresAt: refresh.expiresAt,
      },
    });

    const session: AuthSession = {
      accessToken: signAccessToken({ sub: user.id, did: device.id }),
      refreshToken: refresh.token,
      user: toPublicUser(user),
    };
    return session;
  });

  /* ---------------- Rotation du refresh token ---------------- */
  app.post('/refresh', async (req) => {
    const { refreshToken } = parseBody(refreshSchema, req.body);
    const device = await prisma.device.findFirst({
      where: { refreshHash: hashToken(refreshToken) },
      include: { user: true },
    });

    if (!device) throw unauthorized('Session inconnue, reconnecte-toi.');
    if (device.expiresAt < new Date()) {
      await prisma.device.delete({ where: { id: device.id } }).catch(() => {});
      throw unauthorized('Session expiree, reconnecte-toi.');
    }

    // Rotation : l'ancien refresh token devient inutilisable.
    const next = issueRefreshToken();
    await prisma.device.update({
      where: { id: device.id },
      data: {
        refreshHash: next.hash,
        expiresAt: next.expiresAt,
        lastActiveAt: new Date(),
      },
    });

    const session: AuthSession = {
      accessToken: signAccessToken({ sub: device.userId, did: device.id }),
      refreshToken: next.token,
      user: toPublicUser(device.user),
    };
    return session;
  });

  /* ---------------- Session courante ---------------- */
  app.get('/me', { preHandler: app.requireAuth }, async (req) => {
    const { userId } = auth(req);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw unauthorized();
    return toPublicUser(user);
  });

  /* ---------------- Deconnexion de cet appareil ---------------- */
  app.post('/logout', { preHandler: app.requireAuth }, async (req) => {
    const { deviceId } = auth(req);
    await prisma.device.delete({ where: { id: deviceId } }).catch(() => {});
    return { ok: true };
  });
}
