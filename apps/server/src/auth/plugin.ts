import type { FastifyInstance, FastifyRequest } from 'fastify';
import { bearer, verifyAccessToken } from './tokens.js';
import { unauthorized } from '../lib/http.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Rempli par le hook `requireAuth`. */
    auth?: { userId: string; deviceId: string };
  }
  interface FastifyInstance {
    requireAuth: (req: FastifyRequest) => Promise<void>;
  }
}

/**
 * Enregistre `fastify.requireAuth`, a brancher en `preHandler` sur les
 * routes protegees. On ne verifie que la signature du JWT ici : la
 * revocation passe par la rotation du refresh token cote Device.
 */
export function registerAuth(app: FastifyInstance) {
  app.decorate('requireAuth', async (req: FastifyRequest) => {
    const token = bearer(req.headers.authorization);
    if (!token) throw unauthorized();
    const payload = verifyAccessToken(token);
    if (!payload) throw unauthorized('Token invalide ou expire');
    req.auth = { userId: payload.sub, deviceId: payload.did };
  });
}

/** Raccourci pour les handlers : garantit la presence de `req.auth`. */
export function auth(req: FastifyRequest): { userId: string; deviceId: string } {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
