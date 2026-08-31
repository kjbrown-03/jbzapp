import { create } from 'zustand';
import { ulid } from 'ulid';
import {
  MESSAGE_PAGE_SIZE,
  type ContactDTO,
  type ConversationDTO,
  type MessageDTO,
  type SendMessageInput,
} from '@jbzapp/shared';
import { get, post } from '../lib/api';
import {
  applyPresence,
  applyReceipt,
  clearUnread,
  confirmMessage,
  db,
  markMessageFailed,
  pendingMessages,
  pruneConversations,
  putLocalMessage,
  replaceContacts,
  upsertConversation,
  upsertConversations,
  upsertMessages,
  type LocalMessage,
} from '../lib/db';
import {
  connectSocket,
  disconnectSocket,
  emitAck,
  getSocket,
} from '../lib/socket';
import { useSession } from './session';

interface MessagePage {
  messages: MessageDTO[];
  hasMore: boolean;
  nextCursor: string | null;
}

interface ChatState {
  connected: boolean;
  /** Discussion affichee : sert a marquer lu a la volee. */
  activeId: string | null;
  /** conversationId -> ids des membres en train d'ecrire. */
  typing: Record<string, string[]>;
  hasMore: Record<string, boolean>;
  cursor: Record<string, string | null>;
  loadingOlder: Record<string, boolean>;

  start: () => void;
  stop: () => void;
  setActive: (id: string | null) => void;

  refreshConversations: () => Promise<void>;
  refreshContacts: () => Promise<void>;
  openConversation: (id: string) => Promise<void>;
  loadOlder: (id: string) => Promise<void>;

  send: (
    conversationId: string,
    body: string,
    replyToId?: string | null,
  ) => Promise<void>;
  retry: (message: LocalMessage) => Promise<void>;
  markRead: (conversationId: string) => Promise<void>;
  notifyTyping: (conversationId: string) => void;
  stopTyping: (conversationId: string) => void;
}

/* ------------------------------------------------------------------ */
/*  Etat hors store : minuteries et garde d'initialisation             */
/* ------------------------------------------------------------------ */

let wired = false;
/** Expiration des indicateurs "ecrit..." : `${convId}|${userId}`. */
const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** Derniere emission "typing" par conversation, pour ne pas spammer. */
const typingSentAt = new Map<string, number>();
const typingStopTimers = new Map<string, ReturnType<typeof setTimeout>>();

const TYPING_TTL = 6000;
const TYPING_THROTTLE = 3000;

async function deliver(draft: LocalMessage) {
  const input: SendMessageInput = {
    conversationId: draft.conversationId,
    clientId: draft.clientId,
    type: draft.type,
    body: draft.body,
    meta: draft.meta,
    replyToId: draft.replyToId,
  };

  try {
    const socket = getSocket();
    // Le serveur est idempotent sur `clientId` : le repli HTTP et un
    // eventuel renvoi ne creent jamais de doublon.
    const server = socket.connected
      ? await emitAck<MessageDTO>((ack) =>
          socket.emit('message:send', input, ack),
        )
      : await post<MessageDTO>(
          `/conversations/${draft.conversationId}/messages`,
          input,
        );
    await confirmMessage(draft.clientId, server);
  } catch {
    await markMessageFailed(draft.clientId);
  }
}

export const useChat = create<ChatState>((set, getState) => ({
  connected: false,
  activeId: null,
  typing: {},
  hasMore: {},
  cursor: {},
  loadingOlder: {},

  /* ---------------- Cycle de vie ---------------- */

  start: () => {
    const socket = connectSocket();
    if (wired) return;
    wired = true;

    socket.on('connect', () => {
      set({ connected: true });
      void getState().refreshConversations();
      void getState().refreshContacts();
      // Tout ce qui n'est pas parti pendant la coupure repart maintenant.
      void pendingMessages().then((list) => {
        for (const draft of list) void deliver(draft);
      });
    });

    socket.on('disconnect', () => set({ connected: false }));

    socket.on('message:new', (message) => {
      void upsertMessages([message]);
      const { activeId } = getState();
      const me = useSession.getState().user;
      if (
        activeId === message.conversationId &&
        me &&
        message.senderId !== me.id &&
        document.visibilityState === 'visible'
      ) {
        void getState().markRead(message.conversationId);
      }
    });

    socket.on('message:updated', (message) => {
      void upsertMessages([message]);
    });

    socket.on('receipt:update', (payload) => {
      void applyReceipt(
        payload.messageIds,
        payload.userId,
        payload.deliveredAt,
        payload.readAt,
      );
    });

    socket.on('conversation:upsert', (conversation) => {
      void upsertConversation(conversation);
    });

    socket.on('presence', ({ userId, isOnline, lastSeenAt }) => {
      void applyPresence(userId, isOnline, lastSeenAt);
    });

    socket.on('typing', ({ conversationId, userId, state }) => {
      const key = `${conversationId}|${userId}`;
      clearTimeout(typingTimers.get(key));
      typingTimers.delete(key);

      const apply = (add: boolean) =>
        set((prev) => {
          const current = prev.typing[conversationId] ?? [];
          const next = add
            ? current.includes(userId)
              ? current
              : [...current, userId]
            : current.filter((id) => id !== userId);
          if (next === current) return prev;
          return { typing: { ...prev.typing, [conversationId]: next } };
        });

      if (state === 'stop') {
        apply(false);
        return;
      }
      apply(true);
      // Si l'expediteur se deconnecte sans envoyer "stop", l'indicateur
      // s'efface tout seul.
      typingTimers.set(
        key,
        setTimeout(() => {
          typingTimers.delete(key);
          apply(false);
        }, TYPING_TTL),
      );
    });
  },

  stop: () => {
    wired = false;
    for (const timer of typingTimers.values()) clearTimeout(timer);
    typingTimers.clear();
    for (const timer of typingStopTimers.values()) clearTimeout(timer);
    typingStopTimers.clear();
    typingSentAt.clear();
    disconnectSocket();
    set({ connected: false, activeId: null, typing: {} });
  },

  setActive: (id) => set({ activeId: id }),

  /* ---------------- Synchronisation ---------------- */

  refreshConversations: async () => {
    const list = await get<ConversationDTO[]>('/conversations');
    await upsertConversations(list);
    await pruneConversations(list.map((c) => c.id));
  },

  refreshContacts: async () => {
    const list = await get<ContactDTO[]>('/contacts');
    await replaceContacts(list);
  },

  openConversation: async (id) => {
    const [conversation, page] = await Promise.all([
      get<ConversationDTO>(`/conversations/${id}`),
      get<MessagePage>(
        `/conversations/${id}/messages?limit=${MESSAGE_PAGE_SIZE}`,
      ),
    ]);
    await upsertConversation(conversation);
    await upsertMessages(page.messages);
    set((prev) => ({
      hasMore: { ...prev.hasMore, [id]: page.hasMore },
      cursor: { ...prev.cursor, [id]: page.nextCursor },
    }));
    if (conversation.unreadCount > 0) await getState().markRead(id);
  },

  loadOlder: async (id) => {
    const { cursor, hasMore, loadingOlder } = getState();
    if (loadingOlder[id] || hasMore[id] === false) return;
    const before = cursor[id];
    if (!before) return;

    set((prev) => ({ loadingOlder: { ...prev.loadingOlder, [id]: true } }));
    try {
      const page = await get<MessagePage>(
        `/conversations/${id}/messages?limit=${MESSAGE_PAGE_SIZE}&before=${before}`,
      );
      await upsertMessages(page.messages);
      set((prev) => ({
        hasMore: { ...prev.hasMore, [id]: page.hasMore },
        cursor: { ...prev.cursor, [id]: page.nextCursor },
      }));
    } finally {
      set((prev) => ({ loadingOlder: { ...prev.loadingOlder, [id]: false } }));
    }
  },

  /* ---------------- Envoi ---------------- */

  send: async (conversationId, body, replyToId = null) => {
    const text = body.trim();
    const me = useSession.getState().user;
    if (!text || !me) return;

    const clientId = ulid();
    // Le brouillon prend le clientId comme cle : `confirmMessage` le
    // remplacera par l'ULID definitif du serveur.
    const draft: LocalMessage = {
      id: clientId,
      clientId,
      conversationId,
      senderId: me.id,
      type: 'text',
      body: text,
      meta: null,
      replyToId,
      createdAt: new Date().toISOString(),
      editedAt: null,
      deletedAt: null,
      receipts: [],
      status: 'pending',
    };

    await putLocalMessage(draft);
    getState().stopTyping(conversationId);
    await deliver(draft);
  },

  retry: async (message) => {
    const draft: LocalMessage = { ...message, status: 'pending' };
    await putLocalMessage(draft);
    await deliver(draft);
  },

  markRead: async (conversationId) => {
    await clearUnread(conversationId);
    const socket = getSocket();
    const upTo = new Date().toISOString();
    if (socket.connected) {
      await emitAck<{ ok: true }>((ack) =>
        socket.emit('message:read', { conversationId, upTo }, ack),
      ).catch(() => {});
      return;
    }
    await post(`/conversations/${conversationId}/read`, { upTo }).catch(
      () => {},
    );
  },

  /* ---------------- Indicateur de saisie ---------------- */

  notifyTyping: (conversationId) => {
    const socket = getSocket();
    if (!socket.connected) return;

    const now = Date.now();
    const last = typingSentAt.get(conversationId) ?? 0;
    if (now - last > TYPING_THROTTLE) {
      typingSentAt.set(conversationId, now);
      socket.emit('typing', { conversationId, state: 'typing' });
    }

    // Silence prolonge = on annonce l'arret, meme sans envoi.
    clearTimeout(typingStopTimers.get(conversationId));
    typingStopTimers.set(
      conversationId,
      setTimeout(() => getState().stopTyping(conversationId), TYPING_THROTTLE),
    );
  },

  stopTyping: (conversationId) => {
    clearTimeout(typingStopTimers.get(conversationId));
    typingStopTimers.delete(conversationId);
    if (!typingSentAt.has(conversationId)) return;
    typingSentAt.delete(conversationId);
    const socket = getSocket();
    if (socket.connected) {
      socket.emit('typing', { conversationId, state: 'stop' });
    }
  },
}));

/* ------------------------------------------------------------------ */
/*  Lectures reactives (Dexie -> React)                                */
/* ------------------------------------------------------------------ */

export const conversationsQuery = () => db.conversations.toArray();

export const messagesQuery = async (conversationId: string) => {
  const rows = await db.messages
    .where('conversationId')
    .equals(conversationId)
    .toArray();
  // Les ULID sont chronologiques : ils departagent deux messages
  // horodates a la meme milliseconde.
  return rows.sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
};

/** Tri de la liste : epingles d'abord, puis activite la plus recente. */
export function sortConversations(list: ConversationDTO[]): ConversationDTO[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}
