import { env } from '../env.js';
import { toWhatsAppJid } from '../lib/phone.js';
import { OtpDeliveryError, type OtpSender } from './types.js';

/**
 * Canal WhatsApp GRATUIT via Baileys.
 *
 * Fonctionne comme WhatsApp Web : ton propre compte WhatsApp devient
 * l'expediteur. Au premier demarrage, un QR code s'affiche dans le
 * terminal — scanne-le depuis WhatsApp > Parametres > Appareils lies.
 * La session est ensuite persistee dans BAILEYS_AUTH_DIR.
 *
 * A savoir : c'est une implementation non officielle du protocole.
 * WhatsApp peut restreindre un numero qui envoie beaucoup de messages
 * non sollicites. Convient a un usage personnel, pas a de la volumetrie.
 */

/** Logger minimal compatible avec l'interface attendue par Baileys. */
function silentLogger(): any {
  const noop = () => {};
  const logger: any = {
    level: 'silent',
    trace: noop,
    debug: noop,
    info: noop,
    warn: noop,
    error: noop,
    fatal: noop,
  };
  logger.child = () => logger;
  return logger;
}

let sock: any = null;
let ready: Promise<void> | null = null;

async function connect(): Promise<void> {
  // Specificateur indirect : baileys est une dependance facultative,
  // TypeScript ne doit pas exiger sa presence a la compilation.
  const BAILEYS = 'baileys';
  const QRCODE = 'qrcode-terminal';

  let baileys: any;
  try {
    baileys = await import(/* @vite-ignore */ BAILEYS);
  } catch (err) {
    throw new OtpDeliveryError(
      'Le paquet "baileys" n\'est pas installe. Lance : pnpm --filter @jbzapp/server otp:whatsapp:install',
      err,
    );
  }

  const makeWASocket = baileys.default ?? baileys.makeWASocket;
  const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } =
    baileys;

  const { state, saveCreds } = await useMultiFileAuthState(env.BAILEYS_AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  await new Promise<void>((resolve, reject) => {
    sock = makeWASocket({
      version,
      auth: state,
      logger: silentLogger(),
      browser: ['JBzapp', 'Chrome', '1.0.0'],
      markOnlineOnConnect: false,
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update: any) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          const qrcode: any = await import(/* @vite-ignore */ QRCODE);
          console.log(
            '\n[otp/baileys] Scanne ce QR depuis WhatsApp > Appareils lies :\n',
          );
          (qrcode.default ?? qrcode).generate(qr, { small: true });
        } catch {
          console.log(`\n[otp/baileys] QR (chaine brute) :\n${qr}\n`);
        }
      }

      if (connection === 'open') {
        console.log('[otp/baileys] Connecte a WhatsApp.');
        resolve();
      }

      if (connection === 'close') {
        const status = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = status === DisconnectReason.loggedOut;
        console.warn(
          `[otp/baileys] Connexion fermee (code ${status ?? '?'}).` +
            (loggedOut
              ? ` Session invalide : supprime ${env.BAILEYS_AUTH_DIR} et rescanne le QR.`
              : ' Reconnexion au prochain envoi.'),
        );
        sock = null;
        ready = null;
        if (loggedOut) reject(new Error('WhatsApp: session deconnectee'));
      }
    });
  });
}

function ensureConnected(): Promise<void> {
  if (!ready) ready = connect().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

export const baileysSender: OtpSender = {
  name: 'whatsapp-baileys',

  async init() {
    await ensureConnected();
  },

  async send(phone, code) {
    await ensureConnected();
    if (!sock) throw new OtpDeliveryError('WhatsApp non connecte');

    const jid = toWhatsAppJid(phone);

    // Verifie que le destinataire a bien WhatsApp avant d'envoyer.
    const [found] = await sock.onWhatsApp(jid);
    if (!found?.exists) {
      throw new OtpDeliveryError(
        `Le numero ${phone} n'a pas de compte WhatsApp`,
      );
    }

    const text =
      `*${code}* est votre code de verification JBzapp.\n\n` +
      `Il expire dans 5 minutes. Ne le partagez avec personne.`;

    try {
      await sock.sendMessage(found.jid ?? jid, { text });
    } catch (err) {
      throw new OtpDeliveryError("Echec de l'envoi WhatsApp", err);
    }
  },

  async close() {
    if (sock) {
      try {
        sock.end(undefined);
      } catch {
        /* ignore */
      }
      sock = null;
      ready = null;
    }
  },
};
