const time = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
});
const dayLong = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const shortDate = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
});

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function dayOffset(iso: string): number {
  const today = startOfDay(new Date());
  const that = startOfDay(new Date(iso));
  return Math.round((today - that) / 86_400_000);
}

/** Heure d'un message : "14:32". */
export const formatTime = (iso: string) => time.format(new Date(iso));

/** Horodatage de la liste des chats : heure aujourd'hui, sinon date. */
export function formatListStamp(iso: string): string {
  const diff = dayOffset(iso);
  if (diff === 0) return time.format(new Date(iso));
  if (diff === 1) return 'Hier';
  if (diff < 7)
    return new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(
      new Date(iso),
    );
  return shortDate.format(new Date(iso));
}

/** Separateur de journee dans la conversation. */
export function formatDaySeparator(iso: string): string {
  const diff = dayOffset(iso);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return 'Hier';
  if (diff < 7) return dayLong.format(new Date(iso));
  return shortDate.format(new Date(iso));
}

/** Ligne de presence sous le nom du contact. */
export function formatPresence(isOnline: boolean, lastSeenAt: string): string {
  if (isOnline) return 'en ligne';
  const diff = dayOffset(lastSeenAt);
  if (diff === 0) return `vu a ${time.format(new Date(lastSeenAt))}`;
  if (diff === 1) return `vu hier a ${time.format(new Date(lastSeenAt))}`;
  return `vu le ${shortDate.format(new Date(lastSeenAt))}`;
}

/** Deux premieres initiales, pour l'avatar par defaut. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

/** Couleur d'avatar deterministe, derivee de l'id. */
const AVATAR_COLORS = [
  '#e17076', '#7bc862', '#65aadd', '#a695e7',
  '#ee7aae', '#faa774', '#6ec9cb', '#d5a04f',
];
export function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]!;
}
