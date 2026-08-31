import clsx from 'clsx';
import type { LocalMessage } from '../lib/db';
import { formatTime } from '../lib/format';
import { IconAlert, IconCheck, IconCheckDouble, IconClock } from './Icons';

/** Coche(s) affichee(s) sous un message qu'on a envoye. */
function Ticks({ message }: { message: LocalMessage }) {
  if (message.status === 'pending') {
    return <IconClock className="text-[13px] text-ink-soft/70" />;
  }
  if (message.status === 'failed') {
    return <IconAlert className="text-[13px] text-red-400" />;
  }

  const targets = message.receipts;
  if (targets.length === 0) {
    return <IconCheck className="text-[13px] text-ink-soft/70" />;
  }
  if (targets.every((r) => r.readAt)) {
    return <IconCheckDouble className="text-[13px] text-sky-400" />;
  }
  if (targets.every((r) => r.deliveredAt)) {
    return <IconCheckDouble className="text-[13px] text-ink-soft/70" />;
  }
  return <IconCheck className="text-[13px] text-ink-soft/70" />;
}

interface MessageBubbleProps {
  message: LocalMessage;
  mine: boolean;
  /** Derniere bulle d'une suite du meme auteur : elle porte la queue. */
  tail: boolean;
  /** Nom de l'auteur, affiche seulement dans les groupes. */
  authorName?: string | null;
  replyTo?: LocalMessage | null;
  onRetry?: (message: LocalMessage) => void;
}

export function MessageBubble({
  message,
  mine,
  tail,
  authorName,
  replyTo,
  onRetry,
}: MessageBubbleProps) {
  const deleted = message.deletedAt !== null;

  return (
    <div
      className={clsx(
        'flex px-3',
        mine ? 'justify-end' : 'justify-start',
        tail ? 'mb-2' : 'mb-0.5',
      )}
    >
      <div
        className={clsx(
          'relative max-w-[80%] rounded-lg px-2.5 py-1.5 shadow-sm sm:max-w-[65%]',
          mine ? 'bg-bubble-out' : 'bg-bubble-in',
          tail && (mine ? 'bubble-out rounded-tr-none' : 'bubble-in rounded-tl-none'),
        )}
      >
        {authorName && !mine && (
          <p className="mb-0.5 text-[13px] font-semibold text-brand">
            {authorName}
          </p>
        )}

        {replyTo && (
          <p className="mb-1 truncate border-l-4 border-brand/70 bg-black/20 py-1 pl-2 text-[13px] text-ink-soft">
            {replyTo.body ?? 'Message'}
          </p>
        )}

        <p
          className={clsx(
            'text-[15px] leading-snug whitespace-pre-wrap break-words',
            deleted && 'italic text-ink-soft',
          )}
        >
          {deleted ? 'Ce message a ete supprime' : message.body}
          {/* Espace reserve pour que l'horodatage ne chevauche jamais le texte. */}
          <span className="inline-block w-16" aria-hidden="true" />
        </p>

        <span className="absolute right-2 bottom-1 flex items-center gap-1 text-[11px] text-ink-soft/80">
          {formatTime(message.createdAt)}
          {mine && <Ticks message={message} />}
        </span>

        {mine && message.status === 'failed' && onRetry && (
          <button
            type="button"
            onClick={() => onRetry(message)}
            className="mt-1 block text-[12px] font-medium text-red-300 underline"
          >
            Non envoye — reessayer
          </button>
        )}
      </div>
    </div>
  );
}

export function DaySeparator({ label }: { label: string }) {
  return (
    <div className="my-3 flex justify-center">
      <span className="rounded-lg bg-panel px-3 py-1 text-[12px] text-ink-soft shadow-sm">
        {label}
      </span>
    </div>
  );
}
