import { useEffect, useRef, useState } from 'react';
import { Palette } from 'lucide-react';
import { CHAT_THEMES, CHAT_WALLPAPERS } from '../utils/theme';

/**
 * Nut chon Chu de mau tin nhan & Anh nen khung chat (dat gon o goc phai Header khung chat)
 */
export default function ThemePickerButton({
  chatThemeId = 'indigo',
  onChangeTheme,
  wallpaperId = 'cloud_pastel',
  onChangeWallpaper
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  if (!onChangeTheme && !onChangeWallpaper) return null;

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs transition ${
          open
            ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
            : 'border-slate-200 text-slate-600 hover:bg-slate-100'
        }`}
        title="Đổi màu tin nhắn & ảnh nền khung chat"
      >
        <Palette className="w-4 h-4 text-indigo-600" />
        <span className="hidden md:inline">Chủ đề &amp; Nền</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-2xl border border-slate-200 p-3 z-50 space-y-3">
          {onChangeTheme && (
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Màu tin nhắn
              </div>
              <div className="space-y-1">
                {Object.values(CHAT_THEMES).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeTheme(t.id)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-left transition ${
                      chatThemeId === t.id
                        ? 'bg-indigo-50 text-indigo-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${t.swatch}`} />
                    <span className="truncate">{t.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {onChangeWallpaper && (
            <div className="pt-2 border-t border-slate-100">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Ảnh nền khung chat
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.values(CHAT_WALLPAPERS).map((wp) => (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => onChangeWallpaper(wp.id)}
                    className={`flex items-center gap-1.5 p-1.5 rounded-lg border text-[11px] text-left transition ${
                      wallpaperId === wp.id
                        ? 'border-indigo-500 bg-indigo-50/70 text-indigo-800 font-semibold'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-md border border-slate-300/70 shrink-0"
                      style={wp.swatchStyle}
                    />
                    <span className="truncate">{wp.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
