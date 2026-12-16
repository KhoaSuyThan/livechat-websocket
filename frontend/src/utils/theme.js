const THEME_KEY = 'livechat_chat_theme';
const WALLPAPER_KEY = 'livechat_chat_wallpaper';

export const CHAT_THEMES = {
  indigo: {
    id: 'indigo',
    label: 'Mặc định Indigo',
    bubbleMine: 'bg-indigo-600 text-white',
    accentBtn: 'bg-indigo-600 hover:bg-indigo-700 text-white',
    swatch: 'bg-indigo-600'
  },
  zalo: {
    id: 'zalo',
    label: 'Zalo Blue',
    bubbleMine: 'bg-sky-600 text-white',
    accentBtn: 'bg-sky-600 hover:bg-sky-700 text-white',
    swatch: 'bg-sky-500'
  },
  messenger: {
    id: 'messenger',
    label: 'Messenger Gradient',
    bubbleMine: 'bg-gradient-to-br from-blue-600 to-violet-600 text-white',
    accentBtn: 'bg-blue-600 hover:bg-blue-700 text-white',
    swatch: 'bg-gradient-to-br from-blue-500 to-violet-600'
  },
  instagram: {
    id: 'instagram',
    label: 'Instagram Rose',
    bubbleMine: 'bg-gradient-to-br from-pink-500 to-rose-600 text-white',
    accentBtn: 'bg-rose-600 hover:bg-rose-700 text-white',
    swatch: 'bg-gradient-to-br from-pink-500 to-rose-600'
  },
  emerald: {
    id: 'emerald',
    label: 'Xanh Emerald',
    bubbleMine: 'bg-emerald-600 text-white',
    accentBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    swatch: 'bg-emerald-600'
  }
};

// Hoa tiet SVG sieu nhe (do mo thap de khong roi mat khi doc tin nhan)
const DOT_PATTERN_SVG =
  "url(\"data:image/svg+xml,%3Csvg width='24' height='24' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Ccircle cx='4' cy='4' r='1.15' fill='%236366f1' fill-opacity='0.09'/%3E%3Ccircle cx='16' cy='16' r='0.9' fill='%230ea5e9' fill-opacity='0.08'/%3E%3C/svg%3E\")";

const DOODLE_PATTERN_SVG =
  "url(\"data:image/svg+xml,%3Csvg width='64' height='64' viewBox='0 0 64 64' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%2394a3b8' stroke-width='1.1' stroke-opacity='0.14'%3E%3Cpath d='M12 16h12a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-6l-4 4v-4h-2a4 4 0 0 1-4-4v-6a4 4 0 0 1 4-4z'/%3E%3Ccircle cx='48' cy='18' r='4'/%3E%3Cpath d='M44 46c0-2.5 2-4 4-2 2-2 4-.5 4 2 0 3.5-4 6-4 6s-4-2.5-4-6z'/%3E%3Cpath d='M15 47l3-3 3 3-3 3z'/%3E%3C/g%3E%3C/svg%3E\")";

export const CHAT_WALLPAPERS = {
  cloud_pastel: {
    id: 'cloud_pastel',
    label: 'Mây xanh dịu (Mặc định)',
    composerCls: 'bg-indigo-100/90 border-indigo-200',
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #93c5fd 0%, #c4b5fd 55%, #f5d0fe 100%)'
    },
    style: {
      backgroundColor: '#dbeafe',
      backgroundImage: `${DOT_PATTERN_SVG}, linear-gradient(150deg, #dbeafe 0%, #e0e7ff 48%, #f3e8ff 100%)`
    }
  },
  warm_doodle: {
    id: 'warm_doodle',
    label: 'Cam đào ấm áp',
    composerCls: 'bg-orange-100/90 border-orange-200',
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #fde68a 0%, #fdba74 100%)'
    },
    style: {
      backgroundColor: '#ffedd5',
      backgroundImage: `${DOODLE_PATTERN_SVG}, linear-gradient(150deg, #fef3c7 0%, #ffedd5 52%, #fecdd3 100%)`
    }
  },
  mint_breeze: {
    id: 'mint_breeze',
    label: 'Bạc hà tươi mát',
    composerCls: 'bg-emerald-100/90 border-emerald-200',
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #6ee7b7 0%, #5eead4 55%, #7dd3fc 100%)'
    },
    style: {
      backgroundColor: '#d1fae5',
      backgroundImage: `${DOT_PATTERN_SVG}, linear-gradient(150deg, #d1fae5 0%, #ccfbf1 50%, #bae6fd 100%)`
    }
  },
  sunset_pastel: {
    id: 'sunset_pastel',
    label: 'Hoàng hôn Pastel',
    composerCls: 'bg-rose-100/90 border-rose-200',
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #fda4af 0%, #e879f9 50%, #fcd34d 100%)'
    },
    style: {
      backgroundColor: '#ffe4e6',
      backgroundImage: `${DOODLE_PATTERN_SVG}, linear-gradient(145deg, #fecdd3 0%, #f5d0fe 52%, #fde68a 100%)`
    }
  },
  lavender_mist: {
    id: 'lavender_mist',
    label: 'Oải hương mộng mơ',
    composerCls: 'bg-violet-100/90 border-violet-200',
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #c4b5fd 0%, #a5b4fc 55%, #f9a8d4 100%)'
    },
    style: {
      backgroundColor: '#ede9fe',
      backgroundImage: `${DOT_PATTERN_SVG}, linear-gradient(150deg, #ddd6fe 0%, #e0e7ff 52%, #fce7f3 100%)`
    }
  },
  minimal_plain: {
    id: 'minimal_plain',
    label: 'Trắng xám tối giản',
    composerCls: 'bg-slate-100 border-slate-200',
    swatchStyle: {
      backgroundColor: '#f8fafc'
    },
    style: {
      backgroundColor: '#edf1f7',
      backgroundImage: 'none'
    }
  }
};

export function getStoredThemeId() {
  const saved = localStorage.getItem(THEME_KEY);
  return saved && CHAT_THEMES[saved] ? saved : 'indigo';
}

export function setStoredThemeId(themeId) {
  if (CHAT_THEMES[themeId]) {
    localStorage.setItem(THEME_KEY, themeId);
  }
}

export function getStoredWallpaperId() {
  const saved = localStorage.getItem(WALLPAPER_KEY);
  return saved && CHAT_WALLPAPERS[saved] ? saved : 'cloud_pastel';
}

export function setStoredWallpaperId(wallpaperId) {
  if (CHAT_WALLPAPERS[wallpaperId]) {
    localStorage.setItem(WALLPAPER_KEY, wallpaperId);
  }
}

export function clearLegacyDarkMode() {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('dark');
  }
  try {
    localStorage.removeItem('livechat_dark_mode');
  } catch {
    // Bo qua neu khong truy cap duoc storage
  }
}
