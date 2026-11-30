const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const shortDateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const fullDateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

const DAY = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Whole calendar days between the date and today (0 = today, 1 = yesterday). */
function daysAgo(date: Date): number {
  return Math.round((startOfDay(new Date()) - startOfDay(date)) / DAY);
}

export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

export function isSameDay(a: string, b: string): boolean {
  return startOfDay(new Date(a)) === startOfDay(new Date(b));
}

/** "Today", "Yesterday", "Monday", or "3 March 2026" for the separators in a chat. */
export function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const days = daysAgo(date);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return weekdayFormat.format(date);
  return fullDateFormat.format(date);
}

/** Time shown in the conversation list. */
export function formatListTime(iso: string): string {
  const date = new Date(iso);
  const days = daysAgo(date);
  if (days === 0) return timeFormat.format(date);
  if (days === 1) return 'Yesterday';
  if (days < 7) return weekdayFormat.format(date);
  return shortDateFormat.format(date);
}

export function formatLastSeen(iso: string | null): string {
  if (!iso) return 'offline';
  const date = new Date(iso);
  const days = daysAgo(date);
  if (days === 0) return `last seen today at ${timeFormat.format(date)}`;
  if (days === 1) return `last seen yesterday at ${timeFormat.format(date)}`;
  return `last seen ${shortDateFormat.format(date)} at ${timeFormat.format(date)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
