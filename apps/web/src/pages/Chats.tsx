import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Avatar } from '../components/Avatar';
import { ChatListItem } from '../components/ChatListItem';
import { EmptyState, OfflineBanner } from '../components/Feedback';
import { IconArchive, IconNewChat, IconSearch, IconSettings } from '../components/Icons';
import { conversationsQuery, sortConversations, useChat } from '../store/chat';
import { useSession } from '../store/session';

export default function Chats() {
  const me = useSession((s) => s.user);
  const typing = useChat((s) => s.typing);
  const connected = useChat((s) => s.connected);

  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const all = useLiveQuery(conversationsQuery, [], []);

  const { visible, archivedCount } = useMemo(() => {
    const sorted = sortConversations(all);
    const needle = search.trim().toLowerCase();
    return {
      archivedCount: sorted.filter((c) => c.archived).length,
      visible: sorted
        .filter((c) => c.archived === showArchived)
        .filter(
          (c) =>
            !needle ||
            (c.title ?? '').toLowerCase().includes(needle) ||
            (c.lastMessage?.body ?? '').toLowerCase().includes(needle),
        ),
    };
  }, [all, search, showArchived]);

  if (!me) return null;

  return (
    <div className="flex h-full flex-col bg-shell">
      {/* --- Barre superieure --- */}
      <header className="safe-top flex items-center gap-3 bg-panel px-4 py-3">
        <Link to="/settings" aria-label="Mon profil">
          <Avatar name={me.name} seed={me.id} url={me.avatarUrl} size={40} />
        </Link>
        <h1 className="flex-1 text-lg font-semibold text-ink">JBzapp</h1>
        <Link
          to="/contacts"
          aria-label="Nouvelle discussion"
          className="rounded-full p-2 text-xl text-ink-soft transition hover:bg-panel-soft hover:text-ink"
        >
          <IconNewChat />
        </Link>
        <Link
          to="/settings"
          aria-label="Reglages"
          className="rounded-full p-2 text-xl text-ink-soft transition hover:bg-panel-soft hover:text-ink"
        >
          <IconSettings />
        </Link>
      </header>

      <OfflineBanner show={!connected} />

      {/* --- Recherche --- */}
      <div className="bg-shell px-3 py-2">
        <div className="flex items-center gap-2 rounded-lg bg-panel px-3 py-2">
          <IconSearch className="text-lg text-ink-soft" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher"
            aria-label="Rechercher une discussion"
            className="w-full bg-transparent text-[15px] text-ink placeholder:text-ink-soft focus:outline-none"
          />
        </div>
      </div>

      {archivedCount > 0 && (
        <button
          type="button"
          onClick={() => setShowArchived((v) => !v)}
          className="flex items-center gap-3 px-4 py-2.5 text-left text-ink-soft transition hover:bg-panel"
        >
          <IconArchive className="text-xl" />
          <span className="flex-1 text-[15px] text-ink">
            {showArchived ? 'Retour aux discussions' : 'Archivees'}
          </span>
          {!showArchived && (
            <span className="text-sm text-brand">{archivedCount}</span>
          )}
        </button>
      )}

      {/* --- Liste --- */}
      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <EmptyState
            title={search ? 'Aucun resultat' : 'Aucune discussion'}
            hint={
              search
                ? undefined
                : 'Ajoute un contact pour commencer a discuter.'
            }
            action={
              !search && (
                <Link
                  to="/contacts"
                  className="rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white"
                >
                  Nouvelle discussion
                </Link>
              )
            }
          />
        ) : (
          visible.map((conversation) => (
            <ChatListItem
              key={conversation.id}
              conversation={conversation}
              meId={me.id}
              typing={typing[conversation.id] ?? []}
            />
          ))
        )}
      </div>
    </div>
  );
}
