/**
 * Contrat commun a tous les canaux d'envoi de code OTP.
 * Ajouter un canal = implementer cette interface et l'enregistrer
 * dans `otp/index.ts`. Aucun autre fichier ne bouge.
 */
export interface OtpSender {
  /** Identifiant du canal, stocke sur la ligne OtpCode. */
  readonly name: string;

  /** Prepare le canal (connexion WhatsApp, verification du token...). */
  init?(): Promise<void>;

  /**
   * Envoie le code au numero (format E.164).
   * Doit lever une erreur si la remise a echoue.
   */
  send(phoneE164: string, code: string): Promise<void>;

  /** Ferme proprement les connexions ouvertes. */
  close?(): Promise<void>;
}

export class OtpDeliveryError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'OtpDeliveryError';
  }
}
