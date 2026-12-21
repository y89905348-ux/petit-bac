import React from 'react';

const PALETTES = [
  'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
  'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  'bg-amber-500/20 text-amber-300 border-amber-500/30',
  'bg-rose-500/20 text-rose-300 border-rose-500/30',
  'bg-sky-500/20 text-sky-300 border-sky-500/30',
  'bg-violet-500/20 text-violet-300 border-violet-500/30'
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getInitials(name: string): string {
  const parts = String(name || '?').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || '?').slice(0, 2).toUpperCase();
}

interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  online?: boolean;
}

export const Avatar: React.FC<AvatarProps> = ({ name, size = 'md', online }) => {
  const palette = PALETTES[hashName(name) % PALETTES.length];
  const dims =
    size === 'sm' ? 'h-8 w-8 text-xs'
    : size === 'lg' ? 'h-12 w-12 text-base'
    : 'h-10 w-10 text-sm';

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${dims} ${palette} flex items-center justify-center rounded-full border font-semibold tracking-tight select-none`}
      >
        {getInitials(name)}
      </div>
      {typeof online === 'boolean' && (
        <span
          className={`absolute bottom-0 right-0 block h-2.5 w-2.5 rounded-full ring-2 ring-surface-900 ${
            online ? 'bg-emerald-500' : 'bg-zinc-600'
          }`}
        />
      )}
    </div>
  );
};
