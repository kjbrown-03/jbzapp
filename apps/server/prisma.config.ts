import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

/**
 * Le CLI Prisma ne lit que le `.env` de son dossier courant, alors que
 * les secrets de JBzapp vivent a la racine du monorepo (c'est ce que
 * pointent deja les scripts `tsx --env-file=../../.env`). On le charge
 * donc explicitement, sinon `prisma db push` ne trouve pas DATABASE_URL.
 *
 * En hebergement (Render, Docker...) ce fichier n'existe pas : les
 * variables arrivent par l'environnement. `loadEnvFile` leverait alors
 * une ENOENT et ferait echouer `prisma migrate deploy` au deploiement.
 */
const envPath = path.join(import.meta.dirname, '..', '..', '.env');
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);

export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
});
