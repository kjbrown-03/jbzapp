import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ERROR_CODES, OTP_LENGTH, type AuthSession } from '@jbzapp/shared';
import { ApiError, post } from '../lib/api';
import { DEFAULT_REGION, dialOf, REGIONS } from '../lib/regions';
import { useSession } from '../store/session';
import { ErrorText, Spinner } from '../components/Feedback';

const CHANNEL_LABEL: Record<string, string> = {
  console: 'Le code est affiche dans le terminal du serveur.',
  'whatsapp-baileys': 'Code envoye sur WhatsApp.',
  'whatsapp-cloud': 'Code envoye sur WhatsApp.',
  telegram: 'Code envoye sur Telegram.',
};

interface OtpResponse {
  phone: string;
  channel: string;
  expiresAt: string;
  isNewUser: boolean;
  devCode?: string;
}

/** Nom lisible de l'appareil, repris dans la liste des sessions. */
function deviceLabel(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Navigateur';
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS/.test(ua)
          ? 'macOS'
          : 'Web';
  return `${browser} ${os}`;
}

export default function Login() {
  const navigate = useNavigate();
  const signIn = useSession((s) => s.signIn);

  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [region, setRegion] = useState(DEFAULT_REGION);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState<OtpResponse | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const codeRef = useRef<HTMLInputElement>(null);

  // Compte a rebours de validite du code.
  useEffect(() => {
    if (step !== 'code') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step]);

  const secondsLeft = useMemo(() => {
    if (!otp) return 0;
    return Math.max(0, Math.round((Date.parse(otp.expiresAt) - now) / 1000));
  }, [otp, now]);

  const dial = dialOf(region);

  const requestCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await post<OtpResponse>('/auth/request-otp', {
        phone: phone.trim(),
        region,
      });
      setOtp(res);
      // En mode console le serveur renvoie le code : on evite un aller-retour.
      setCode(res.devCode ?? '');
      setStep('code');
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Envoi impossible pour l'instant.",
      );
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!otp) return;
    setError(null);
    setBusy(true);
    try {
      const session = await post<AuthSession>('/auth/verify-otp', {
        phone: otp.phone,
        code: code.trim(),
        ...(otp.isNewUser ? { name: name.trim() } : {}),
        deviceName: deviceLabel(),
      });
      signIn(session);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === ERROR_CODES.NAME_REQUIRED) {
        setOtp({ ...otp, isNewUser: true });
      }
      setError(err instanceof ApiError ? err.message : 'Verification impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="safe-top safe-bottom flex min-h-full items-center justify-center bg-shell px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <img
            src="/icons/icon-192.png"
            alt=""
            className="mx-auto mb-4 h-16 w-16 rounded-2xl"
          />
          <h1 className="text-2xl font-semibold text-ink">JBzapp</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {step === 'phone'
              ? 'Entre ton numero pour recevoir un code de verification.'
              : `Code envoye au ${otp?.phone}`}
          </p>
        </div>

        {step === 'phone' ? (
          <form onSubmit={requestCode} className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm text-ink-soft">Pays</span>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full rounded-xl bg-panel px-4 py-3 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
              >
                {REGIONS.map((r) => (
                  <option key={r.code + r.dial} value={r.code}>
                    {r.label} ({r.dial})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm text-ink-soft">
                Numero de telephone
              </span>
              <div className="flex items-center gap-2 rounded-xl bg-panel px-4 py-3 focus-within:ring-2 focus-within:ring-brand">
                <span className="text-ink-soft">{dial}</span>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  autoFocus
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="07 00 00 00 00"
                  className="w-full bg-transparent text-ink placeholder:text-ink-soft/60 focus:outline-none"
                />
              </div>
            </label>

            <ErrorText>{error}</ErrorText>

            <button
              type="submit"
              disabled={busy || phone.trim().length < 6}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 font-medium text-white transition disabled:opacity-50"
            >
              {busy && <Spinner />}
              Recevoir le code
            </button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <p className="text-center text-sm text-ink-soft">
              {CHANNEL_LABEL[otp?.channel ?? ''] ?? 'Code envoye.'}
            </p>

            <input
              ref={codeRef}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={OTP_LENGTH}
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH))
              }
              placeholder="000000"
              aria-label="Code de verification"
              className="w-full rounded-xl bg-panel py-3 text-center text-2xl tracking-[0.5em] text-ink placeholder:text-ink-soft/40 focus:outline-none focus:ring-2 focus:ring-brand"
            />

            {otp?.isNewUser && (
              <label className="block">
                <span className="mb-1.5 block text-sm text-ink-soft">
                  Ton nom (visible par tes contacts)
                </span>
                <input
                  type="text"
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Baptiste"
                  className="w-full rounded-xl bg-panel px-4 py-3 text-ink placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </label>
            )}

            <ErrorText>{error}</ErrorText>

            <button
              type="submit"
              disabled={
                busy ||
                code.length !== OTP_LENGTH ||
                (otp?.isNewUser === true && name.trim().length === 0)
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 font-medium text-white transition disabled:opacity-50"
            >
              {busy && <Spinner />}
              Se connecter
            </button>

            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                onClick={() => {
                  setStep('phone');
                  setCode('');
                  setError(null);
                }}
                className="text-ink-soft underline"
              >
                Changer de numero
              </button>

              <button
                type="button"
                onClick={() => void requestCode()}
                disabled={busy || secondsLeft > 0}
                className="text-brand disabled:text-ink-soft"
              >
                {secondsLeft > 0
                  ? `Renvoyer dans ${secondsLeft}s`
                  : 'Renvoyer le code'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
