import { useEffect } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import Chats from './pages/Chats';
import Chat from './pages/Chat';
import Contacts from './pages/Contacts';
import Login from './pages/Login';
import Settings from './pages/Settings';
import { Spinner } from './components/Feedback';
import { useChat } from './store/chat';
import { useSession } from './store/session';

/** Ecran de droite quand rien n'est ouvert (visible seulement en large). */
function Placeholder() {
  return (
    <div className="chat-canvas flex h-full flex-col items-center justify-center gap-3 text-center">
      <img src="/icons/icon-192.png" alt="" className="h-20 w-20 rounded-3xl opacity-80" />
      <p className="text-lg text-ink">JBzapp</p>
      <p className="max-w-xs text-sm text-ink-soft">
        Choisis une discussion pour commencer, ou ajoute un contact.
      </p>
    </div>
  );
}

/**
 * Deux colonnes sur grand ecran, une seule sur telephone : la liste
 * s'efface des qu'une discussion est ouverte, comme WhatsApp.
 */
function Shell() {
  const { pathname } = useLocation();
  const detailOpen = pathname !== '/';

  return (
    <div className="flex h-full">
      <aside
        className={clsx(
          'h-full w-full md:w-[380px] md:shrink-0 md:border-r md:border-line',
          detailOpen && 'hidden md:block',
        )}
      >
        <Chats />
      </aside>

      <main
        className={clsx(
          'h-full min-w-0 flex-1',
          !detailOpen && 'hidden md:block',
        )}
      >
        <Routes>
          <Route path="/" element={<Placeholder />} />
          <Route path="/chat/:id" element={<Chat />} />
          <Route path="/contacts" element={<Contacts />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Placeholder />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  const navigate = useNavigate();
  const loading = useSession((s) => s.loading);
  const hydrate = useSession((s) => s.hydrate);
  // L'id seul : editer son profil ne doit pas relancer la socket.
  const userId = useSession((s) => s.user?.id ?? null);
  const start = useChat((s) => s.start);
  const stop = useChat((s) => s.stop);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!userId) return;
    start();
    return () => stop();
  }, [userId, start, stop]);

  /* Clic sur une notification : le service worker demande la navigation. */
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; path?: string } | null;
      if (data?.type === 'navigate' && data.path) navigate(data.path);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () =>
      navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-shell text-ink-soft">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return userId ? <Shell /> : <Login />;
}
