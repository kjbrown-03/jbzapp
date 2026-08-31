import webpush from 'web-push';

/**
 * Genere une paire de cles VAPID pour le Web Push.
 * Usage :  pnpm keys:vapid
 * Puis colle les deux lignes affichees dans ton .env
 */
const keys = webpush.generateVAPIDKeys();

console.log('\nColle ces lignes dans ton .env :\n');
console.log(`VAPID_PUBLIC_KEY="${keys.publicKey}"`);
console.log(`VAPID_PRIVATE_KEY="${keys.privateKey}"\n`);
