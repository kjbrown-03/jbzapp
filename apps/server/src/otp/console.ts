import { formatPhone } from '../lib/phone.js';
import type { OtpSender } from './types.js';

/**
 * Canal de developpement : le code s'affiche dans le terminal du serveur.
 * Combine a OTP_EXPOSE_CODE=true, il est aussi renvoye dans la reponse
 * HTTP pour que tu puisses te connecter sans second appareil.
 */
export const consoleSender: OtpSender = {
  name: 'console',
  async send(phone, code) {
    const line = '─'.repeat(46);
    console.log(
      `\n┌${line}┐\n` +
        `│  JBzapp — code de verification                │\n` +
        `│  ${formatPhone(phone).padEnd(43)}│\n` +
        `│  >>>  ${code}  <<<${' '.repeat(27)}│\n` +
        `└${line}┘\n`,
    );
  },
};
