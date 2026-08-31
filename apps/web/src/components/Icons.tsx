/**
 * Icones inline : aucune dependance, taille pilotee par `font-size`
 * (width/height en `1em`) et couleur heritee via `currentColor`.
 */
interface IconProps {
  className?: string;
}

const base = {
  viewBox: '0 0 24 24',
  width: '1em',
  height: '1em',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export const IconBack = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </svg>
);

export const IconSend = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M4 4l16 8-16 8 3-8-3-8z" />
  </svg>
);

export const IconSearch = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);

export const IconNewChat = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.9 8.9 0 0 1-3.8-.9L3 21l1.9-5a8.4 8.4 0 0 1 3.6-11.4 8.9 8.9 0 0 1 9.5 1" />
    <path d="M17 3v6M14 6h6" />
  </svg>
);

export const IconSettings = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" />
  </svg>
);

export const IconCheck = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M4 12.5l5 5L20 6.5" />
  </svg>
);

export const IconCheckDouble = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M1 12.5l4.5 4.5L15 7.5" />
    <path d="M8.5 12.5L13 17l9.5-9.5" />
  </svg>
);

export const IconClock = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const IconAlert = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5M12 16.5v.01" />
  </svg>
);

export const IconMore = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <circle cx="12" cy="5" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="12" cy="19" r="1" />
  </svg>
);

export const IconPin = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M9 4h6l-1 6 3 3H7l3-3-1-6z" />
    <path d="M12 13v7" />
  </svg>
);

export const IconMute = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M18 9a6 6 0 0 0-9.3-5" />
    <path d="M6 9v4l-2 4h13" />
    <path d="M10 21a2 2 0 0 0 4 0" />
    <path d="M3 3l18 18" />
  </svg>
);

export const IconBell = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M18 9a6 6 0 1 0-12 0v4l-2 4h16l-2-4z" />
    <path d="M10 21a2 2 0 0 0 4 0" />
  </svg>
);

export const IconArchive = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <rect x="3" y="4" width="18" height="4" rx="1" />
    <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" />
    <path d="M10 12h4" />
  </svg>
);

export const IconLogout = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M15 17l5-5-5-5" />
    <path d="M20 12H9" />
    <path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6" />
  </svg>
);

export const IconTrash = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
  </svg>
);

export const IconUserPlus = ({ className }: IconProps) => (
  <svg {...base} className={className} aria-hidden="true">
    <circle cx="9" cy="8" r="4" />
    <path d="M2 21a7 7 0 0 1 14 0" />
    <path d="M19 8v6M22 11h-6" />
  </svg>
);
