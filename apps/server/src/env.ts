import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .enum(['true', 'false'])
    .default(def ? 'true' : 'false')
    .transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET doit faire au moins 16 caracteres'),
  OTP_PEPPER: z.string().min(8, 'OTP_PEPPER doit faire au moins 8 caracteres'),

  OTP_PROVIDER: z
    .enum(['console', 'whatsapp-baileys', 'whatsapp-cloud', 'telegram'])
    .default('console'),
  // Defaut sur false : un oubli de configuration doit echouer en sur, pas
  // en ouvert. Le .env de dev l'active explicitement.
  OTP_EXPOSE_CODE: bool(false),

  BAILEYS_AUTH_DIR: z.string().default('./.baileys-auth'),

  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_TEMPLATE_NAME: z.string().default('jbzapp_otp'),
  WHATSAPP_TEMPLATE_LANG: z.string().default('fr'),

  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),

  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@example.com'),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error('\n[env] Configuration invalide :\n');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('\nCopie .env.example en .env et remplis les valeurs.\n');
  process.exit(1);
}

const data = parsed.data;

// Renvoyer le code OTP dans la reponse HTTP permet a n'importe qui de
// prendre la main sur n'importe quel numero. Tolerable en dev derriere
// localhost, jamais sur une instance publique : on l'ecrase ici plutot
// que de dependre d'un .env de production correctement rempli.
if (data.OTP_EXPOSE_CODE && data.NODE_ENV === 'production') {
  console.warn(
    '[env] OTP_EXPOSE_CODE=true ignore en production : le code ne sera pas renvoye au client.',
  );
  data.OTP_EXPOSE_CODE = false;
}

export const env = data;
export const isDev = env.NODE_ENV === 'development';
