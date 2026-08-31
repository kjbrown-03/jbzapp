import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { env, isDev } from './env.js';
import { disconnectDb, prisma } from './db.js';
import { registerAuth } from './auth/plugin.js';
import { notFound, sendError } from './lib/http.js';
import { authRoutes } from './routes/auth.js';
import { userRoutes } from './routes/users.js';
import { contactRoutes } from './routes/contacts.js';
import { conversationRoutes } from './routes/conversations.js';
import { pushRoutes } from './routes/push.js';
import { attachRealtime } from './realtime/socket.js';
import { closeOtpSender, initOtpSender } from './otp/index.js';
import { initPush } from './services/push-service.js';

const app = Fastify({
  logger: isDev
    ? { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss' } } }
    : true,
});

app.setErrorHandler((err, _req, reply) => sendError(reply, err));

await app.register(cors, {
  origin: env.WEB_ORIGIN.split(',').map((o) => o.trim()),
  credentials: true,
});

registerAuth(app);

app.get('/health', async () => ({
  ok: true,
  service: 'jbzapp',
  time: new Date().toISOString(),
}));

await app.register(authRoutes, { prefix: '/api/auth' });
await app.register(userRoutes, { prefix: '/api/users' });
await app.register(contactRoutes, { prefix: '/api/contacts' });
await app.register(conversationRoutes, { prefix: '/api/conversations' });
await app.register(pushRoutes, { prefix: '/api/push' });

initPush();
await initOtpSender();

// En production, ce meme service sert le build du front : une seule
// origine pour les pages, l'API et le WebSocket, donc aucun CORS a
// traverser et un seul service a heberger. En dev, Vite s'en charge
// via son proxy.
if (!isDev) {
  const webDist = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../web/dist',
  );
  await app.register(fastifyStatic, { root: webDist });

  // Les routes du routeur client (/contacts, /chat/:id...) n'existent
  // pas sur le disque : on rend index.html. L'API, elle, doit 404.
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api') || req.url.startsWith('/socket.io')) {
      return sendError(reply, notFound());
    }
    return reply.sendFile('index.html');
  });
}

// Socket.IO se greffe sur le serveur HTTP de Fastify : il faut donc que
// celui-ci soit deja demarre.
await app.listen({ port: env.PORT, host: '0.0.0.0' });
attachRealtime(app);

app.log.info(`API prete sur http://localhost:${env.PORT}`);
app.log.info(`Front autorise : ${env.WEB_ORIGIN}`);

// Au demarrage, personne n'est connecte : on remet la presence a plat.
await prisma.user.updateMany({
  where: { isOnline: true },
  data: { isOnline: false },
});

async function shutdown(signal: string) {
  app.log.info(`${signal} recu, arret en cours...`);
  await closeOtpSender().catch(() => {});
  await app.close().catch(() => {});
  await disconnectDb().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
