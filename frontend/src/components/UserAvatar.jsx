import { useEffect, useState } from 'react';
import { Bot } from 'lucide-react';

const AVATAR_PALETTE = [
  'bg-indigo-100 text-indigo-700',
  'bg-sky-100 text-sky-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-800',
  'bg-rose-100 text-rose-700',
  'bg-violet-100 text-violet-700',
  'bg-teal-100 text-teal-700'
];

const SIZE_CLASSES = {
  xs: { box: 'w-6 h-6 text-[10px]', dot: 'w-2 h-2 border' },
  sm: { box: 'w-7 h-7 text-[11px]', dot: 'w-2 h-2 border' },
  md: { box: 'w-9 h-9 text-xs', dot: 'w-2.5 h-2.5 border-2' },
  lg: { box: 'w-11 h-11 text-sm', dot: 'w-3 h-3 border-2' },
  xl: { box: 'w-24 h-24 text-2xl', dot: 'w-4 h-4 border-2' }
};

function getInitials(name) {
  if (!name || !name.trim()) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function pickPaletteClass(name) {
  if (!name) return AVATAR_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

/**
 * Hien thi Avatar tron kieu Messenger:
 * - Neu co avatarUrl -> hien thi anh
 * - Neu chua co anh -> hien thi chu cai dau tren nen mau pastel co dinh theo ten
 * - Ho tro cham trang thai Online/Offline
 */
export default function UserAvatar({
  name,
  avatarUrl,
  size = 'md',
  isOnline,
  isBot = false,
  className = ''
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const dim = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  const showImage = Boolean(avatarUrl) && !imgError && !isBot;

  return (
    <div className={`relative inline-flex shrink-0 select-none ${dim.box} ${className}`}>
      {isBot ? (
        <div className="w-full h-full rounded-full bg-violet-100 text-violet-700 border border-violet-200 flex items-center justify-center">
          <Bot className="w-1/2 h-1/2" />
        </div>
      ) : showImage ? (
        <img
          src={avatarUrl}
          alt={name || 'Avatar'}
          onError={() => setImgError(true)}
          className="w-full h-full rounded-full object-cover border border-slate-200 bg-white"
        />
      ) : (
        <div
          className={`w-full h-full rounded-full font-bold flex items-center justify-center border border-black/5 ${pickPaletteClass(
            name
          )}`}
        >
          {getInitials(name)}
        </div>
      )}

      {typeof isOnline === 'boolean' && (
        <span
          className={`absolute bottom-0 right-0 rounded-full border-white ${dim.dot} ${
            isOnline ? 'bg-emerald-500' : 'bg-slate-400'
          }`}
        />
      )}
    </div>
  );
}
