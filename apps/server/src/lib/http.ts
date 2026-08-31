import type { FastifyReply } from 'fastify';
import type { TypeOf, ZodTypeAny } from 'zod';
import { ERROR_CODES, type ErrorCode } from '@jbzapp/shared';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (code: ErrorCode | string, msg: string, details?: unknown) =>
  new HttpError(400, code, msg, details);
export const unauthorized = (msg = 'Authentification requise') =>
  new HttpError(401, ERROR_CODES.UNAUTHORIZED, msg);
export const forbidden = (msg = 'Acces refuse') =>
  new HttpError(403, ERROR_CODES.FORBIDDEN, msg);
export const notFound = (msg = 'Introuvable') =>
  new HttpError(404, ERROR_CODES.NOT_FOUND, msg);
export const tooMany = (code: ErrorCode | string, msg: string) =>
  new HttpError(429, code, msg);

export function sendError(reply: FastifyReply, err: unknown) {
  if (err instanceof HttpError) {
    return reply.status(err.status).send({
      error: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }
  reply.log.error(err);
  return reply.status(500).send({
    error: 'INTERNAL',
    message: 'Erreur interne du serveur',
  });
}

/**
 * Valide un body avec Zod et leve une HttpError 400 lisible si invalide.
 *
 * Le generique porte sur le schema, pas sur son type de sortie : sans
 * cela TypeScript deduit le type d'ENTREE, et un champ pourvu d'un
 * `.default()` (comme `type` dans sendMessageSchema) ressort optionnel
 * alors que Zod l'a rempli.
 */
export function parseBody<S extends ZodTypeAny>(
  schema: S,
  body: unknown,
): TypeOf<S> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw badRequest(
      ERROR_CODES.VALIDATION,
      'Donnees invalides',
      result.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    );
  }
  return result.data;
}
