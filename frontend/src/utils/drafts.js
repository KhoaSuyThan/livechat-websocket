const DRAFT_STORAGE_PREFIX = 'livechat_drafts_';

function getStorageKey(userId) {
  return `${DRAFT_STORAGE_PREFIX}${userId}`;
}

export function loadUserDrafts(userId) {
  if (!userId) return {};
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const cleaned = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.length > 0) {
        cleaned[k] = v;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function saveUserDrafts(userId, drafts) {
  if (!userId) return;
  try {
    const key = getStorageKey(userId);
    const cleaned = {};
    for (const [k, v] of Object.entries(drafts || {})) {
      if (typeof v === 'string' && v.length > 0) {
        cleaned[k] = v;
      }
    }
    if (Object.keys(cleaned).length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(cleaned));
    }
  } catch {
    // Bo qua loi quota/storage
  }
}
