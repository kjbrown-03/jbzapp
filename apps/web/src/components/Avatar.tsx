import clsx from 'clsx';
import { avatarColor, initials } from '../lib/format';

interface AvatarProps {
  name: string;
  /** Id stable : garantit la meme couleur d'une session a l'autre. */
  seed: string;
  url?: string | null;
  size?: number;
  online?: boolean;
  className?: string;
}

export function Avatar({
  name,
  seed,
  url,
  size = 48,
  online,
  className,
}: AvatarProps) {
  return (
    <span
      className={clsx('relative inline-block shrink-0', className)}
      style={{ width: size, height: size }}
    >
      {url ? (
        <img
          src={url}
          alt=""
          className="h-full w-full rounded-full object-cover"
          loading="lazy"
        />
      ) : (
        <span
          className="flex h-full w-full items-center justify-center rounded-full font-semibold text-white select-none"
          style={{
            background: avatarColor(seed),
            fontSize: Math.max(11, size * 0.38),
          }}
          aria-hidden="true"
        >
          {initials(name)}
        </span>
      )}

      {online && (
        <span
          className="absolute right-0 bottom-0 rounded-full border-2 border-panel bg-brand"
          style={{ width: size * 0.28, height: size * 0.28 }}
          aria-label="en ligne"
        />
      )}
    </span>
  );
}
