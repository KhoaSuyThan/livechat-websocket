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
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #eef2ff 0%, #f0f9ff 50%, #f8fafc 100%)'
    },
    style: {
      backgroundColor: '#f4f8ff',
      backgroundImage: `${DOT_PATTERN_SVG}, linear-gradient(160deg, #eff6ff 0%, #f5f7ff 48%, #f8fafc 100%)`
    }
  },
  warm_doodle: {
    id: 'warm_doodle',
    label: 'Giấy ấm họa tiết',
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #fefce8 0%, #fff7ed 100%)'
    },
    style: {
      backgroundColor: '#fdfaf3',
      backgroundImage: `${DOODLE_PATTERN_SVG}, linear-gradient(160deg, #fefcf6 0%, #faf6ee 100%)`
    }
  },
  mint_breeze: {
    id: 'mint_breeze',
    label: 'Bạc hà thư giãn',
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #ecfdf5 0%, #f0fdfa 100%)'
    },
    style: {
      backgroundColor: '#f1fbf7',
      backgroundImage: `${DOT_PATTERN_SVG}, linear-gradient(160deg, #ecfdf5 0%, #f0fdfa 55%, #f8fafc 100%)`
    }
  },
  sunset_pastel: {
    id: 'sunset_pastel',
    label: 'Hoàng hôn Pastel',
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #fff1f2 0%, #fdf2f8 50%, #fef3c7 100%)'
    },
    style: {
      backgroundColor: '#fdf6f8',
      backgroundImage: `${DOODLE_PATTERN_SVG}, linear-gradient(155deg, #fff1f2 0%, #fdf4ff 55%, #fffbeb 100%)`
    }
  },
  lavender_mist: {
    id: 'lavender_mist',
    label: 'Oải hương nhẹ',
    swatchStyle: {
      backgroundImage: 'linear-gradient(135deg, #f5f3ff 0%, #eef2ff 100%)'
    },
    style: {
      backgroundColor: '#f6f5ff',
      backgroundImage: `${DOT_PATTERN_SVG}, linear-gradient(160deg, #f5f3ff 0%, #eef2ff 60%, #f8fafc 100%)`
    }
  },
  minimal_plain: {
    id: 'minimal_plain',
    label: 'Trắng xám tối giản',
    swatchStyle: {
      backgroundColor: '#f8fafc'
    },
    style: {
      backgroundColor: '#f8fafc',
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
