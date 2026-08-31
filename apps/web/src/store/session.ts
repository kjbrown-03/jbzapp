import { create } from 'zustand';
import type { AuthSession, PublicUser } from '@jbzapp/shared';
import { ApiError, clearSession, get, loadSession, post, saveSession } from '../lib/api';
import { wipeLocalData } from '../lib/db';

/**
 * Profil garde en clair a cote des jetons : l'application s'ouvre sur la
 * bonne identite meme sans reseau, au lieu de retomber sur l'ecran de
 * connexion alors que la session est parfaitement valide.
 */
const USER_KEY = 'jbzapp.user';

function loadCachedUser(): PublicUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as PublicUser) : null;
  } catch {
    return null;
  }
}

function cacheUser(user: PublicUser | null) {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
}

interface SessionState {
  user: PublicUser | null;
  /** `true` tant qu'on n'a pas verifie la session stockee. */
  loading: boolean;
  setUser: (user: PublicUser | null) => void;
  hydrate: () => Promise<void>;
  signIn: (session: AuthSession) => void;
  signOut: () => Promise<void>;
}

export const useSession = create<SessionState>((set) => ({
  user: null,
  loading: true,

  setUser: (user) => {
    cacheUser(user);
    set({ user });
  },

  /** Au demarrage : on tente /auth/me avec le token stocke. */
  hydrate: async () => {
    if (!loadSession()) {
      cacheUser(null);
      set({ user: null, loading: false });
      return;
    }

    // Affichage immediat depuis le cache, puis confirmation par le serveur.
    const cached = loadCachedUser();
    if (cached) set({ user: cached, loading: false });

    try {
      const user = await get<PublicUser>('/auth/me');
      cacheUser(user);
      set({ user, loading: false });
    } catch (err) {
      // Reponse du serveur (401 apres echec du refresh) : session morte.
      if (err instanceof ApiError) {
        clearSession();
        cacheUser(null);
        set({ user: null, loading: false });
        return;
      }
      // Simple panne reseau : on reste connecte avec les donnees locales.
      set({ user: cached, loading: false });
    }
  },

  signIn: (session) => {
    saveSession({
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
    });
    cacheUser(session.user);
    set({ user: session.user, loading: false });
  },

  signOut: async () => {
    await post('/auth/logout').catch(() => {});
    clearSession();
    cacheUser(null);
    // La base locale contient les messages : on la vide a la deconnexion.
    await wipeLocalData().catch(() => {});
    set({ user: null, loading: false });
    location.replace('/');
  },
}));
