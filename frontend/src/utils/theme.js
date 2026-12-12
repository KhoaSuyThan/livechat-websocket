const THEME_KEY = 'livechat_chat_theme';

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

export function getStoredThemeId() {
  const saved = localStorage.getItem(THEME_KEY);
  return saved && CHAT_THEMES[saved] ? saved : 'indigo';
}

export function setStoredThemeId(themeId) {
  if (CHAT_THEMES[themeId]) {
    localStorage.setItem(THEME_KEY, themeId);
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
