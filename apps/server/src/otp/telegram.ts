import { env } from '../env.js';
import { formatPhone } from '../lib/phone.js';
import { OtpDeliveryError, type OtpSender } from './types.js';

/**
 * Canal Telegram — GRATUIT et illimite, mais avec une limite de principe :
 * un bot Telegram ne peut PAS ecrire a un numero de telephone, seulement
 * a un chat qui l'a demarre.
 *
 * Ce canal est donc un relais d'administration : tous les codes arrivent
 * sur TON chat (TELEGRAM_CHAT_ID). Tres pratique pendant le developpement
 * et pour un cercle de testeurs a qui tu transmets le code. Pour de vrais
 * utilisateurs inconnus, utilise whatsapp-baileys ou whatsapp-cloud.
 *
 * Mise en place :
 *  1. Cree un bot avec @BotFather -> tu recois TELEGRAM_BOT_TOKEN
 *  2. Envoie un message a ton bot
 *  3. Ouvre https://api.telegram.org/bot<TOKEN>/getUpdates et releve
 *     result[0].message.chat.id -> TELEGRAM_CHAT_ID
 */
export const telegramSender: OtpSender = {
  name: 'telegram',

  async init() {
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
      throw new Error(
        'OTP_PROVIDER=telegram requiert TELEGRAM_BOT_TOKEN et TELEGRAM_CHAT_ID dans .env',
      );
    }
  },

  async send(phone, code) {
    const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        parse_mode: 'HTML',
        text:
          `<b>JBzapp</b> — code de verification\n` +
          `Numero : <code>${formatPhone(phone)}</code>\n` +
          `Code : <b>${code}</b>`,
      }),
    });

    if (!res.ok) {
      throw new OtpDeliveryError(
        `Telegram a repondu ${res.status}: ${await res.text()}`,
      );
    }
  },
};
