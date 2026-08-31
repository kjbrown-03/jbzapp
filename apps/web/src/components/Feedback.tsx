import type { ReactNode } from 'react';
import clsx from 'clsx';

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        'inline-block animate-spin rounded-full border-2 border-current border-t-transparent',
        className ?? 'h-4 w-4',
      )}
      role="status"
      aria-label="chargement"
    />
  );
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
      {icon && <div className="text-4xl text-ink-soft/60">{icon}</div>}
      <p className="text-ink">{title}</p>
      {hint && <p className="max-w-xs text-sm text-ink-soft">{hint}</p>}
      {action}
    </div>
  );
}

/** Bandeau discret affiche quand la socket est coupee. */
export function OfflineBanner({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="bg-amber-900/40 px-4 py-1.5 text-center text-xs text-amber-200">
      Connexion perdue. Les messages partiront des le retour du reseau.
    </div>
  );
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p className="text-sm text-red-400">{children}</p>;
}
