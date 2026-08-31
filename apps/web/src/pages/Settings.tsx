import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PublicUser } from '@jbzapp/shared';
import { del, get, patch } from '../lib/api';
import { disablePush, enablePush, pushState, type PushState } from '../lib/push';
import { Avatar } from '../components/Avatar';
import { ErrorText, Spinner } from '../components/Feedback';
import { IconBack, IconBell, IconLogout, IconTrash } from '../components/Icons';
import { useSession } from '../store/session';

interface DeviceRow {
  id: string;
  name: string;
  platform: string;
  lastActiveAt: string;
  createdAt: string;
  current: boolean;
}

const PUSH_LABEL: Record<PushState, string> = {
  on: 'Notifications activees',
  off: 'Notifications desactivees',
  denied: 'Notifications bloquees par le navigateur',
  unavailable: 'Le serveur n a pas de cles VAPID configurees',
  unsupported: 'Ce navigateur ne gere pas les notifications',
};

export default function Settings() {
  const navigate = useNavigate();
  const me = useSession((s) => s.user);
  const setUser = useSession((s) => s.setUser);
  const signOut = useSession((s) => s.signOut);

  const [name, setName] = useState(me?.name ?? '');
  const [about, setAbout] = useState(me?.about ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [push, setPush] = useState<PushState>('off');
  const [pushBusy, setPushBusy] = useState(false);
  const [devices, setDevices] = useState<DeviceRow[]>([]);

  useEffect(() => {
    void pushState().then(setPush);
    void get<DeviceRow[]>('/users/me/devices')
      .then(setDevices)
      .catch(() => {});
  }, []);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const user = await patch<PublicUser>('/users/me', {
        name: name.trim(),
        about: about.trim(),
      });
      setUser(user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError('Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const togglePush = async () => {
    setPushBusy(true);
    try {
      setPush(push === 'on' ? await disablePush() : await enablePush());
    } finally {
      setPushBusy(false);
    }
  };

  const revoke = async (id: string) => {
    await del(`/users/me/devices/${id}`).catch(() => {});
    setDevices((list) => list.filter((d) => d.id !== id));
  };

  if (!me) return null;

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
        <h1 className="flex-1 text-lg font-semibold text-ink">Reglages</h1>
      </header>

      <div className="flex-1 overflow-y-auto">
        {/* --- Profil --- */}
        <form onSubmit={saveProfile} className="border-b border-line p-4">
          <div className="mb-4 flex items-center gap-4">
            <Avatar name={me.name} seed={me.id} url={me.avatarUrl} size={64} />
            <div className="min-w-0">
              <p className="truncate text-[17px] text-ink">{me.name}</p>
              <p className="truncate text-sm text-ink-soft">{me.phone}</p>
            </div>
          </div>

          <label className="mb-3 block">
            <span className="mb-1.5 block text-sm text-ink-soft">Nom</span>
            <input
              type="text"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl bg-panel px-4 py-2.5 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </label>

          <label className="mb-3 block">
            <span className="mb-1.5 block text-sm text-ink-soft">
              Statut (140 caracteres)
            </span>
            <input
              type="text"
              maxLength={140}
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              placeholder="Disponible"
              className="w-full rounded-xl bg-panel px-4 py-2.5 text-ink placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </label>

          <ErrorText>{error}</ErrorText>

          <button
            type="submit"
            disabled={saving || name.trim().length === 0}
            className="flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 font-medium text-white transition disabled:opacity-50"
          >
            {saving && <Spinner />}
            {saved ? 'Enregistre' : 'Enregistrer'}
          </button>
        </form>

        {/* --- Notifications --- */}
        <section className="border-b border-line p-4">
          <button
            type="button"
            onClick={() => void togglePush()}
            disabled={
              pushBusy ||
              push === 'unsupported' ||
              push === 'unavailable' ||
              push === 'denied'
            }
            className="flex w-full items-center gap-3 text-left disabled:opacity-60"
          >
            <IconBell className="text-xl text-brand" />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] text-ink">Notifications</span>
              <span className="block text-[13px] text-ink-soft">
                {PUSH_LABEL[push]}
              </span>
            </span>
            {pushBusy ? (
              <Spinner />
            ) : (
              <span
                className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition ${
                  push === 'on' ? 'bg-brand' : 'bg-panel-soft'
                }`}
                aria-hidden="true"
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white transition ${
                    push === 'on' ? 'translate-x-5' : ''
                  }`}
                />
              </span>
            )}
          </button>
        </section>

        {/* --- Appareils lies --- */}
        <section className="border-b border-line p-4">
          <h2 className="mb-3 text-[15px] text-ink">Appareils connectes</h2>
          <ul className="space-y-2">
            {devices.map((device) => (
              <li key={device.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-ink">
                    {device.name}
                    {device.current && (
                      <span className="ml-2 text-[12px] text-brand">
                        cet appareil
                      </span>
                    )}
                  </span>
                  <span className="block text-[13px] text-ink-soft">
                    {new Date(device.lastActiveAt).toLocaleString('fr-FR')}
                  </span>
                </span>
                {!device.current && (
                  <button
                    type="button"
                    onClick={() => void revoke(device.id)}
                    aria-label={`Deconnecter ${device.name}`}
                    className="rounded-full p-2 text-lg text-ink-soft transition hover:bg-panel hover:text-red-400"
                  >
                    <IconTrash />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* --- Deconnexion --- */}
        <section className="p-4">
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex items-center gap-3 text-[15px] text-red-400"
          >
            <IconLogout className="text-xl" />
            Se deconnecter
          </button>
        </section>
      </div>
    </div>
  );
}
