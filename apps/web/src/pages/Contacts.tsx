import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import type { ContactDTO, ConversationDTO } from '@jbzapp/shared';
import { ApiError, post } from '../lib/api';
import { db, upsertConversation } from '../lib/db';
import { DEFAULT_REGION, dialOf, REGIONS } from '../lib/regions';
import { formatPresence } from '../lib/format';
import { Avatar } from '../components/Avatar';
import { EmptyState, ErrorText, Spinner } from '../components/Feedback';
import { IconBack, IconUserPlus } from '../components/Icons';
import { useChat } from '../store/chat';

interface AddContactResponse {
  contact: ContactDTO;
  conversationId: string;
}

export default function Contacts() {
  const navigate = useNavigate();
  const refreshContacts = useChat((s) => s.refreshContacts);

  const [region, setRegion] = useState(DEFAULT_REGION);
  const [phone, setPhone] = useState('');
  const [alias, setAlias] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const contacts = useLiveQuery(
    () => db.contacts.orderBy('alias').toArray(),
    [],
    [] as ContactDTO[],
  );

  const addContact = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await post<AddContactResponse>('/contacts', {
        phone: phone.trim(),
        region,
        ...(alias.trim() ? { alias: alias.trim() } : {}),
      });
      await refreshContacts();
      setPhone('');
      setAlias('');
      navigate(`/chat/${res.conversationId}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Ajout impossible pour l'instant.",
      );
    } finally {
      setBusy(false);
    }
  };

  const openDirect = async (userId: string) => {
    setError(null);
    try {
      const conversation = await post<ConversationDTO>('/conversations/direct', {
        userId,
      });
      await upsertConversation(conversation);
      navigate(`/chat/${conversation.id}`);
    } catch {
      setError("Impossible d'ouvrir la discussion.");
    }
  };

  return (
    <div className="flex h-full flex-col bg-shell">
      <header className="safe-top flex items-center gap-3 bg-panel px-2 py-3 sm:px-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="Retour"
          className="rounded-full p-2 text-xl text-ink-soft transition hover:bg-panel-soft md:hidden"
        >
          <IconBack />
        </button>
        <h1 className="flex-1 text-lg font-semibold text-ink">
          Nouvelle discussion
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto">
        {/* --- Ajout par numero --- */}
        <form onSubmit={addContact} className="space-y-3 border-b border-line p-4">
          <p className="flex items-center gap-2 text-[15px] text-ink">
            <IconUserPlus className="text-xl text-brand" />
            Ajouter un contact
          </p>

          <div className="flex gap-2">
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              aria-label="Pays"
              className="w-28 rounded-xl bg-panel px-3 py-2.5 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            >
              {REGIONS.map((r) => (
                <option key={r.code + r.dial} value={r.code}>
                  {r.code} {r.dial}
                </option>
              ))}
            </select>

            <input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={`${dialOf(region)} 07 00 00 00 00`}
              aria-label="Numero du contact"
              className="min-w-0 flex-1 rounded-xl bg-panel px-4 py-2.5 text-ink placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>

          <input
            type="text"
            maxLength={40}
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            placeholder="Nom (optionnel)"
            aria-label="Nom du contact"
            className="w-full rounded-xl bg-panel px-4 py-2.5 text-ink placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-brand"
          />

          <ErrorText>{error}</ErrorText>

          <button
            type="submit"
            disabled={busy || phone.trim().length < 6}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 font-medium text-white transition disabled:opacity-50"
          >
            {busy && <Spinner />}
            Ajouter et discuter
          </button>
        </form>

        {/* --- Contacts deja enregistres --- */}
        {contacts.length === 0 ? (
          <EmptyState
            title="Aucun contact"
            hint="Ajoute un numero deja inscrit sur JBzapp pour lancer une discussion."
          />
        ) : (
          <ul>
            {contacts.map((contact) => (
              <li key={contact.id}>
                <button
                  type="button"
                  onClick={() => void openDirect(contact.user.id)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-panel"
                >
                  <Avatar
                    name={contact.alias}
                    seed={contact.user.id}
                    url={contact.user.avatarUrl}
                    online={contact.user.isOnline}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] text-ink">
                      {contact.alias}
                    </span>
                    <span className="block truncate text-[13px] text-ink-soft">
                      {contact.user.about ||
                        formatPresence(
                          contact.user.isOnline,
                          contact.user.lastSeenAt,
                        )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
