import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import type { ConversationDTO } from '@jbzapp/shared';
import { patch } from '../lib/api';
import { db, upsertConversation, type LocalMessage } from '../lib/db';
import { formatDaySeparator, formatPresence } from '../lib/format';
import { Avatar } from '../components/Avatar';
import { Composer } from '../components/Composer';
import { EmptyState, OfflineBanner, Spinner } from '../components/Feedback';
import { DaySeparator, MessageBubble } from '../components/MessageBubble';
import { IconArchive, IconBack, IconMore, IconMute, IconPin } from '../components/Icons';
import { messagesQuery, useChat } from '../store/chat';
import { useSession } from '../store/session';

/** Meme jour civil ? sert a poser les separateurs de date. */
const sameDay = (a: string, b: string) =>
  new Date(a).toDateString() === new Date(b).toDateString();

export default function Chat() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const me = useSession((s) => s.user);

  const setActive = useChat((s) => s.setActive);
  const openConversation = useChat((s) => s.openConversation);
  const loadOlder = useChat((s) => s.loadOlder);
  const send = useChat((s) => s.send);
  const retry = useChat((s) => s.retry);
  const markRead = useChat((s) => s.markRead);
  const notifyTyping = useChat((s) => s.notifyTyping);
  const stopTyping = useChat((s) => s.stopTyping);
  const connected = useChat((s) => s.connected);
  const hasMore = useChat((s) => s.hasMore[id] ?? false);
  const loadingOlder = useChat((s) => s.loadingOlder[id] ?? false);
  const typingIds = useChat((s) => s.typing[id]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const conversation = useLiveQuery(() => db.conversations.get(id), [id]);
  const messages = useLiveQuery(() => messagesQuery(id), [id], []);

  const scroller = useRef<HTMLDivElement>(null);
  /** Hauteur avant chargement d'anciens messages, pour ne pas sauter. */
  const restoreFrom = useRef<number | null>(null);
  const atBottom = useRef(true);

  /* --- Ouverture : historique + accuse de lecture --- */
  useEffect(() => {
    if (!id) return;
    setActive(id);
    setError(null);
    openConversation(id).catch(() =>
      setError('Discussion indisponible hors ligne.'),
    );
    return () => setActive(null);
  }, [id, setActive, openConversation]);

  /* --- Revenir sur l'onglet marque la discussion comme lue --- */
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void markRead(id);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [id, markRead]);

  /* --- Position de defilement --- */
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (restoreFrom.current !== null) {
      el.scrollTop = el.scrollHeight - restoreFrom.current;
      restoreFrom.current = null;
      return;
    }
    if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (el.scrollTop < 80 && hasMore && !loadingOlder) {
      restoreFrom.current = el.scrollHeight;
      void loadOlder(id);
    }
  };

  const peer = useMemo(
    () => conversation?.members.find((m) => m.id !== me?.id) ?? null,
    [conversation, me?.id],
  );

  const byId = useMemo(() => {
    const map = new Map<string, LocalMessage>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const applySetting = async (body: Record<string, unknown>) => {
    setMenuOpen(false);
    const updated = await patch<ConversationDTO>(
      `/conversations/${id}/settings`,
      body,
    ).catch(() => null);
    if (updated) await upsertConversation(updated);
  };

  if (!me) return null;

  const title = conversation?.title ?? peer?.name ?? 'Discussion';
  const someoneTyping = (typingIds?.length ?? 0) > 0;
  const subtitle = someoneTyping
    ? 'ecrit...'
    : peer
      ? formatPresence(peer.isOnline, peer.lastSeenAt)
      : conversation
        ? `${conversation.members.length} membres`
        : '';

  return (
    <div className="flex h-full flex-col">
      {/* --- En-tete --- */}
      <header className="safe-top relative z-20 flex items-center gap-3 bg-panel px-2 py-2 sm:px-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="Retour"
          className="rounded-full p-2 text-xl text-ink-soft transition hover:bg-panel-soft md:hidden"
        >
          <IconBack />
        </button>

        <Avatar
          name={title}
          seed={peer?.id ?? id}
          url={conversation?.iconUrl}
          size={40}
        />

        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] text-ink">{title}</p>
          <p
            className={`truncate text-[13px] ${
              someoneTyping ? 'text-brand' : 'text-ink-soft'
            }`}
          >
            {subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Options de la discussion"
          aria-expanded={menuOpen}
          className="rounded-full p-2 text-xl text-ink-soft transition hover:bg-panel-soft"
        >
          <IconMore />
        </button>

        {menuOpen && (
          <>
            {/* Fond transparent : un clic ailleurs referme le menu. */}
            <div
              className="fixed inset-0 z-10"
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute top-14 right-3 z-20 w-56 overflow-hidden rounded-lg bg-panel-soft py-1 shadow-lg">
              <button
                type="button"
                onClick={() =>
                  void applySetting({ pinned: !conversation?.pinned })
                }
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[15px] text-ink hover:bg-panel"
              >
                <IconPin className="text-lg text-ink-soft" />
                {conversation?.pinned ? 'Ne plus epingler' : 'Epingler'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void applySetting({
                    muteHours: conversation?.muted ? null : 8,
                  })
                }
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[15px] text-ink hover:bg-panel"
              >
                <IconMute className="text-lg text-ink-soft" />
                {conversation?.muted
                  ? 'Reactiver les sons'
                  : 'Mettre en sourdine (8 h)'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void applySetting({ archived: !conversation?.archived })
                }
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[15px] text-ink hover:bg-panel"
              >
                <IconArchive className="text-lg text-ink-soft" />
                {conversation?.archived ? 'Desarchiver' : 'Archiver'}
              </button>
            </div>
          </>
        )}
      </header>

      <OfflineBanner show={!connected} />

      {/* --- Fil de discussion --- */}
      <div
        ref={scroller}
        onScroll={onScroll}
        className="chat-canvas flex-1 overflow-y-auto py-3"
      >
        {loadingOlder && (
          <div className="flex justify-center py-2 text-ink-soft">
            <Spinner />
          </div>
        )}

        {messages.length === 0 ? (
          <EmptyState
            title={error ?? 'Aucun message'}
            hint={error ? undefined : 'Envoie le premier message.'}
          />
        ) : (
          messages.map((message, index) => {
            const previous = index > 0 ? messages[index - 1] : undefined;
            const next =
              index < messages.length - 1 ? messages[index + 1] : undefined;
            const newDay =
              !previous || !sameDay(previous.createdAt, message.createdAt);
            // La bulle porte la queue si elle finit une serie du meme auteur.
            const tail =
              !next ||
              next.senderId !== message.senderId ||
              !sameDay(next.createdAt, message.createdAt);
            const author = conversation?.members.find(
              (m) => m.id === message.senderId,
            );

            return (
              <div key={message.id}>
                {newDay && (
                  <DaySeparator label={formatDaySeparator(message.createdAt)} />
                )}
                <MessageBubble
                  message={message}
                  mine={message.senderId === me.id}
                  tail={tail}
                  authorName={
                    conversation?.type === 'group' &&
                    (!previous || previous.senderId !== message.senderId)
                      ? (author?.name ?? null)
                      : null
                  }
                  replyTo={
                    message.replyToId ? (byId.get(message.replyToId) ?? null) : null
                  }
                  onRetry={(m) => void retry(m)}
                />
              </div>
            );
          })
        )}
      </div>

      <Composer
        onSend={(text) => void send(id, text)}
        onTyping={() => notifyTyping(id)}
        onStopTyping={() => stopTyping(id)}
      />
    </div>
  );
}
