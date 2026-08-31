import webpush from 'web-push';
import type { MessageDTO } from '@jbzapp/shared';
import { prisma } from '../db.js';
import { env } from '../env.js';

let configured = false;

export function initPush(): boolean {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    console.warn(
      '[push] VAPID absent : les notifications sont desactivees. Genere les cles avec "pnpm keys:vapid".',
    );
    return false;
  }
  webpush.setVapidDetails(
    env.VAPID_SUBJECT,
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY,
  );
  configured = true;
  console.log('[push] Web Push actif.');
  return true;
}

export function pushEnabled() {
  return configured;
}

interface PushPayload {
  title: string;
  body: string;
  conversationId: string;
  messageId: string;
  icon?: string;
}

async function sendTo(userId: string, payload: PushPayload) {
  if (!configured) return;

  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  const json = JSON.stringify(payload);

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          json,
        );
      } catch (err: unknown) {
        // 404/410 : abonnement revoque cote navigateur, on le purge.
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.pushSubscription
            .delete({ where: { id: sub.id } })
            .catch(() => {});
        } else {
          console.error('[push] Envoi echoue :', err);
        }
      }
    }),
  );
}

const PREVIEW: Record<string, string> = {
  image: '📷 Photo',
  video: '🎥 Video',
  audio: '🎤 Message vocal',
  document: '📄 Document',
};

/** Notifie un destinataire hors ligne, sauf si la conversation est en sourdine. */
export async function notifyNewMessage(userId: string, message: MessageDTO) {
  const participant = await prisma.participant.findUnique({
    where: {
      conversationId_userId: { conversationId: message.conversationId, userId },
    },
  });
  if (participant?.mutedUntil && participant.mutedUntil > new Date()) return;

  const sender = await prisma.user.findUnique({
    where: { id: message.senderId },
    select: { name: true, avatarUrl: true },
  });

  await sendTo(userId, {
    title: sender?.name ?? 'Nouveau message',
    body: PREVIEW[message.type] ?? message.body?.slice(0, 120) ?? 'Message',
    conversationId: message.conversationId,
    messageId: message.id,
    ...(sender?.avatarUrl ? { icon: sender.avatarUrl } : {}),
  });
}
