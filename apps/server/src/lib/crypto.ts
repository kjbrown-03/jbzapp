import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../env.js';
import { OTP_LENGTH } from '@jbzapp/shared';

/** Code numerique a 6 chiffres, tire d'une source cryptographique. */
export function generateOtp(): string {
  let code = '';
  for (let i = 0; i < OTP_LENGTH; i += 1) code += randomInt(0, 10).toString();
  return code;
}

/** SHA-256(code + pepper). Le pepper vit dans .env, jamais en base. */
export function hashOtp(code: string): string {
  return createHash('sha256').update(`${code}${env.OTP_PEPPER}`).digest('hex');
}

/** Comparaison a temps constant de deux hex de meme longueur. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** Refresh token : 48 octets aleatoires en base64url. */
export function generateRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

/** On ne stocke que le hash du refresh token (il est deja a haute entropie). */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
