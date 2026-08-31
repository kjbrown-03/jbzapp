import Dexie, { type EntityTable } from 'dexie';
import type { ContactDTO, ConversationDTO, MessageDTO } from '@jbzapp/shared';

/**
 * Miroir local des donnees serveur.
 *
 * L'UI ne lit QUE cette base : l'app s'ouvre instantanement et reste
 * consultable hors ligne. Le reseau ne fait qu'alimenter ces tables.
 */

export type SendStatus = 'pending' | 'sent' | 'failed';

export interface LocalMessage extends MessageDTO {
  /** Present tant que le serveur n'a pas confirme le message. */
  status?: SendStatus;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

const db = new Dexie('jbzapp') as Dexie & {
  conversations: EntityTable<ConversationDTO, 'id'>;
  messages: EntityTable<LocalMessage, 'id'>;
  contacts: EntityTable<ContactDTO, 'id'>;
  meta: EntityTable<MetaRow, 'key'>;
};

db.version(1).stores({
  conversations: 'id, updatedAt, pinned, archived',
  // Les ids sont des ULID : l'index compose donne l'ordre chronologique.
  messages: 'id, conversationId, [conversationId+id], createdAt, status',
  contacts: 'id, alias',
  meta: 'key',
});

export { db };

/* ------------------------------------------------------------------ */
/*  Ecritures                                                          */
/* ------------------------------------------------------------------ */

export async function upsertConversations(list: ConversationDTO[]) {
  await db.conversations.bulkPut(list);
}

export async function upsertConversation(conv: ConversationDTO) {
  await db.conversations.put(conv);
}

export async function upsertMessages(list: MessageDTO[]) {
  await db.messages.bulkPut(list.map((m) => ({ ...m, status: 'sent' as const })));
}

export async function putLocalMessage(message: LocalMessage) {
  await db.messages.put(message);
}

/**
 * Remplace le brouillon local par le message confirme.
 * L'id temporaire (clientId) laisse la place a l'ULID du serveur.
 */
export async function confirmMessage(clientId: string, server: MessageDTO) {
  await db.transaction('rw', db.messages, async () => {
    await db.messages.delete(clientId);
    await db.messages.put({ ...server, status: 'sent' });
  });
}

export async function markMessageFailed(clientId: string) {
  await db.messages.update(clientId, { status: 'failed' });
}

/** Applique un accuse (recu / lu) aux messages concernes. */
export async function applyReceipt(
  messageIds: string[],
  userId: string,
  deliveredAt: string | null,
  readAt: string | null,
) {
  await db.transaction('rw', db.messages, async () => {
    for (const id of messageIds) {
      const msg = await db.messages.get(id);
      if (!msg) continue;
      const receipts = [...msg.receipts];
      const idx = receipts.findIndex((r) => r.userId === userId);
      const next = {
        userId,
        deliveredAt: deliveredAt ?? receipts[idx]?.deliveredAt ?? null,
        readAt: readAt ?? receipts[idx]?.readAt ?? null,
      };
      if (idx >= 0) receipts[idx] = next;
      else receipts.push(next);
      await db.messages.put({ ...msg, receipts });
    }
  });
}

/** Messages restes en attente : rejoues a la reconnexion. */
export async function pendingMessages(): Promise<LocalMessage[]> {
  const rows = await db.messages
    .where('status')
    .anyOf('pending', 'failed')
    .toArray();
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function wipeLocalData() {
  await db.delete();
}

/** Repercute un changement de presence sur toutes les conversations. */
export async function applyPresence(
  userId: string,
  isOnline: boolean,
  lastSeenAt: string,
) {
  await db.conversations
    .toCollection()
    .modify((conv) => {
      const member = conv.members.find((m) => m.id === userId);
      if (!member) return;
      member.isOnline = isOnline;
      member.lastSeenAt = lastSeenAt;
    });
}

/** Remet le compteur a zero sans attendre l'aller-retour serveur. */
export async function clearUnread(conversationId: string) {
  await db.conversations.update(conversationId, { unreadCount: 0 });
}

/**
 * Aligne le miroir local sur la liste du serveur : une conversation
 * disparue ailleurs ne doit pas rester affichee ici.
 */
export async function pruneConversations(keepIds: string[]) {
  if (keepIds.length === 0) {
    await db.conversations.clear();
    return;
  }
  await db.conversations.where('id').noneOf(keepIds).delete();
}

export async function replaceContacts(list: ContactDTO[]) {
  await db.transaction('rw', db.contacts, async () => {
    await db.contacts.clear();
    await db.contacts.bulkPut(list);
  });
}
