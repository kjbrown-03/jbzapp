import jwt from 'jsonwebtoken';
import { env } from '../env.js';
import { ACCESS_TOKEN_TTL, REFRESH_TOKEN_TTL_DAYS } from '@jbzapp/shared';
import { generateRefreshToken, hashToken } from '../lib/crypto.js';

export interface AccessPayload {
  sub: string; // userId
  did: string; // deviceId
}

export function signAccessToken(payload: AccessPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_TTL,
    issuer: 'jbzapp',
  });
}

export function verifyAccessToken(token: string): AccessPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { issuer: 'jbzapp' });
    if (typeof decoded === 'string') return null;
    const { sub, did } = decoded as Record<string, unknown>;
    if (typeof sub !== 'string' || typeof did !== 'string') return null;
    return { sub, did };
  } catch {
    return null;
  }
}

export function issueRefreshToken(): {
  token: string;
  hash: string;
  expiresAt: Date;
} {
  const token = generateRefreshToken();
  return {
    token,
    hash: hashToken(token),
    expiresAt: new Date(
      Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    ),
  };
}

/** Extrait le token d'un header "Authorization: Bearer xxx". */
export function bearer(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token;
}
