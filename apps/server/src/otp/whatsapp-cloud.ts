import { env } from '../env.js';
import { OtpDeliveryError, type OtpSender } from './types.js';

const GRAPH_VERSION = 'v21.0';

/**
 * Canal WhatsApp OFFICIEL (Meta Cloud API).
 *
 * Facture par Meta au message (pas de marge d'intermediaire), autour de
 * 0,01 a 0,05 EUR selon le pays. Zero risque de bannissement.
 *
 * Prerequis cote Meta :
 *  1. Compte Meta Business + application WhatsApp
 *  2. Un numero d'expedition (le numero de test offert suffit pour dev)
 *  3. Un template de categorie "authentication" valide, avec un
 *     parametre body et un bouton "copier le code".
 *
 * Le template attendu par defaut (WHATSAPP_TEMPLATE_NAME=jbzapp_otp) :
 *     Body   : "{{1}} est votre code de verification."
 *     Bouton : type "Copy code", parametre {{1}}
 */
export const whatsappCloudSender: OtpSender = {
  name: 'whatsapp-cloud',

  async init() {
    if (!env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_ACCESS_TOKEN) {
      throw new Error(
        'OTP_PROVIDER=whatsapp-cloud requiert WHATSAPP_PHONE_NUMBER_ID et WHATSAPP_ACCESS_TOKEN dans .env',
      );
    }
  },

  async send(phone, code) {
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

    const payload = {
      messaging_product: 'whatsapp',
      to: phone.replace(/\D/g, ''),
      type: 'template',
      template: {
        name: env.WHATSAPP_TEMPLATE_NAME,
        language: { code: env.WHATSAPP_TEMPLATE_LANG },
        components: [
          {
            type: 'body',
            parameters: [{ type: 'text', text: code }],
          },
          {
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: code }],
          },
        ],
      },
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const detail = await res.text();
      throw new OtpDeliveryError(
        `WhatsApp Cloud API a repondu ${res.status}: ${detail}`,
      );
    }
  },
};
