import type { AuthSession } from '@jbzapp/shared';

const STORAGE_KEY = 'jbzapp.session';

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
}

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: StoredSession) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}

/** Appelé quand le refresh token n'est plus valide : l'app doit deconnecter. */
let onSessionLost: (() => void) | null = null;
export function setSessionLostHandler(fn: () => void) {
  onSessionLost = fn;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/**
 * Un seul rafraichissement a la fois : si trois requetes tombent en 401
 * simultanement, elles attendent toutes la meme promesse.
 */
let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const session = loadSession();
  if (!session?.refreshToken) return null;

  refreshing ??= (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!res.ok) {
        clearSession();
        onSessionLost?.();
        return null;
      }
      const data = (await res.json()) as AuthSession;
      saveSession({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      });
      return data.accessToken;
    } finally {
      // Libere le verrou au tick suivant pour que les appelants
      // en attente lisent bien la valeur resolue.
      queueMicrotask(() => {
        refreshing = null;
      });
    }
  })();

  return refreshing;
}

interface ApiOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** Interne : evite une boucle de rafraichissement. */
  _retried?: boolean;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { body, _retried, headers, ...rest } = options;
  const token = loadSession()?.accessToken;

  const res = await fetch(`/api${path}`, {
    ...rest,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (res.status === 401 && !_retried) {
    const fresh = await refreshAccessToken();
    if (fresh) return api<T>(path, { ...options, _retried: true });
  }

  if (res.status === 204) return undefined as T;

  const payload = await res.json().catch(() => null);

  if (!res.ok) {
    throw new ApiError(
      res.status,
      (payload?.error as string) ?? 'UNKNOWN',
      (payload?.message as string) ?? `Erreur ${res.status}`,
      payload?.details,
    );
  }

  return payload as T;
}

export const get = <T,>(path: string) => api<T>(path);
export const post = <T,>(path: string, body?: unknown) =>
  api<T>(path, { method: 'POST', body });
export const patch = <T,>(path: string, body?: unknown) =>
  api<T>(path, { method: 'PATCH', body });
export const del = <T,>(path: string) => api<T>(path, { method: 'DELETE' });
