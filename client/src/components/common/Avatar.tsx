import { useState } from 'react';
import { IconUsers } from './Icons';

const COLORS = [
  'bg-rose-500',
  'bg-orange-500',
  'bg-amber-600',
  'bg-emerald-600',
  'bg-teal-600',
  'bg-sky-600',
  'bg-indigo-500',
  'bg-violet-500',
  'bg-fuchsia-600',
  'bg-pink-500',
];

const SIZES = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-10 w-10 text-sm',
  md: 'h-12 w-12 text-base',
  lg: 'h-20 w-20 text-2xl',
  xl: 'h-32 w-32 text-4xl',
} as const;

function colorFor(seed: string): string {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length]!;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase();
}

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: keyof typeof SIZES;
  online?: boolean;
  group?: boolean;
  /** Stable value (usually the id) so the fallback colour doesn't change with the name. */
  seed?: string;
}

export function Avatar({ name, src, size = 'md', online = false, group = false, seed }: AvatarProps) {
  return (
    <div className={`relative shrink-0 ${SIZES[size]}`}>
      {src ? (
        <AvatarImage key={src} src={src} name={name} fallback={<Fallback name={name} group={group} seed={seed} />} />
      ) : (
        <Fallback name={name} group={group} seed={seed} />
      )}
      {online && (
        <span
          className="absolute right-0 bottom-0 block h-[28%] min-h-2.5 w-[28%] min-w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-surface-dark"
          aria-label="online"
        />
      )}
    </div>
  );
}

function AvatarImage({ src, name, fallback }: { src: string; name: string; fallback: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <img src={src} alt={name} onError={() => setFailed(true)} className="h-full w-full rounded-full object-cover" loading="lazy" />
  );
}

function Fallback({ name, group, seed }: { name: string; group: boolean; seed?: string }) {
  return (
    <div
      className={`flex h-full w-full items-center justify-center rounded-full font-semibold text-white select-none ${colorFor(seed ?? name)}`}
    >
      {group ? <IconUsers className="h-1/2 w-1/2" /> : initials(name)}
    </div>
  );
}
