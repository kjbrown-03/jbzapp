import { parsePhoneNumberFromString } from 'libphonenumber-js';
import type { CountryCode } from 'libphonenumber-js';

/**
 * Normalise un numero saisi librement vers E.164 (+2250700000000).
 * `region` sert de repli quand l'utilisateur tape un numero local
 * sans indicatif (ex: "07 00 00 00 00" + region "CI").
 */
export function normalizePhone(
  raw: string,
  region?: string,
): string | null {
  const parsed = parsePhoneNumberFromString(
    raw.trim(),
    region ? (region.toUpperCase() as CountryCode) : undefined,
  );
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

/** Format lisible pour l'UI : +225 07 00 00 00 00 */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}

/** Identifiant WhatsApp attendu par Baileys : 2250700000000@s.whatsapp.net */
export function toWhatsAppJid(e164: string): string {
  return `${e164.replace(/\D/g, '')}@s.whatsapp.net`;
}
