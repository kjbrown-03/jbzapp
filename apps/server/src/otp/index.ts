import { env } from '../env.js';
import { consoleSender } from './console.js';
import { baileysSender } from './baileys.js';
import { whatsappCloudSender } from './whatsapp-cloud.js';
import { telegramSender } from './telegram.js';
import type { OtpSender } from './types.js';

const REGISTRY: Record<string, OtpSender> = {
  console: consoleSender,
  'whatsapp-baileys': baileysSender,
  'whatsapp-cloud': whatsappCloudSender,
  telegram: telegramSender,
};

let active: OtpSender = REGISTRY[env.OTP_PROVIDER] ?? consoleSender;

/** Canal effectivement utilise (peut differer de l'env si le repli a joue). */
export function getOtpSender(): OtpSender {
  return active;
}

/**
 * Initialise le canal choisi au demarrage du serveur.
 * Un echec n'est pas fatal : on retombe sur le canal console pour ne pas
 * bloquer le developpement (le code reste lisible dans le terminal).
 */
export async function initOtpSender(): Promise<OtpSender> {
  console.log(`[otp] Canal demande : ${active.name}`);
  if (!active.init) return active;
  try {
    await active.init();
    console.log(`[otp] Canal pret : ${active.name}`);
  } catch (err) {
    console.error(
      `[otp] Initialisation de "${active.name}" impossible :`,
      err instanceof Error ? err.message : err,
    );
    console.error('[otp] Repli sur le canal "console".');
    active = consoleSender;
  }
  return active;
}

export async function closeOtpSender(): Promise<void> {
  await active.close?.();
}

export type { OtpSender } from './types.js';
export { OtpDeliveryError } from './types.js';
