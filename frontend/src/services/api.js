const TOKEN_KEY = 'livechat_token';
const USER_KEY = 'livechat_user';

export function getAuthStorage() {
  const token = localStorage.getItem(TOKEN_KEY);
  const userRaw = localStorage.getItem(USER_KEY);
  let user = null;
  try {
    user = userRaw ? JSON.parse(userRaw) : null;
  } catch {
    user = null;
  }
  return { token, user };
}

export function setAuthStorage(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthStorage() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request(path, options = {}) {
  const { token } = getAuthStorage();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }

  if (!res.ok) {
    const err = new Error(data?.message || `Lỗi máy chủ (${res.status})`);
    err.status = res.status;
    throw err;
  }

  return data;
}

async function uploadFile(path, file, extraFields = {}) {
  const { token } = getAuthStorage();
  const formData = new FormData();
  formData.append('file', file);
  for (const [k, v] of Object.entries(extraFields)) {
    if (v !== null && v !== undefined) {
      formData.append(k, String(v));
    }
  }

  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: formData
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }

  if (!res.ok) {
    const err = new Error(data?.message || `Tải tệp thất bại (${res.status})`);
    err.status = res.status;
    throw err;
  }

  return data;
}

export const authApi = {
  login: (username, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    }),
  register: (username, password, fullName, role, department = null) =>
    request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, fullName, role, department })
    }),
  customerEnter: (contact, displayName = '') =>
    request('/api/auth/customer-enter', {
      method: 'POST',
      body: JSON.stringify({ contact, displayName })
    }),
  me: () => request('/api/auth/me'),
  logout: () =>
    request('/api/auth/logout', {
      method: 'POST'
    }),
  updateProfile: (fullName) =>
    request('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify({ fullName })
    }),
  uploadAvatar: (file) => uploadFile('/api/auth/avatar', file),
  deleteAvatar: () =>
    request('/api/auth/avatar', {
      method: 'DELETE'
    }),
  changePassword: (currentPassword, newPassword) =>
    request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword })
    })
};

export const sessionsApi = {
  list: () => request('/api/sessions'),
  create: (initialMessage = null, department = null, projectName = null) =>
    request('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ initialMessage, department, projectName })
    }),
  assign: (sessionId, department, projectName = null) =>
    request(`/api/sessions/${sessionId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ department, projectName })
    }),
  updateProject: (sessionId, projectName) =>
    request(`/api/sessions/${sessionId}/project`, {
      method: 'POST',
      body: JSON.stringify({ projectName })
    }),
  accept: (sessionId) =>
    request(`/api/sessions/${sessionId}/accept`, {
      method: 'POST'
    }),
  transfer: (sessionId, department) =>
    request(`/api/sessions/${sessionId}/transfer`, {
      method: 'POST',
      body: JSON.stringify({ department })
    }),
  close: (sessionId) =>
    request(`/api/sessions/${sessionId}/close`, {
      method: 'POST'
    }),
  remove: (sessionId) =>
    request(`/api/sessions/${sessionId}`, {
      method: 'DELETE'
    }),
  rate: (sessionId, rating, comment) =>
    request(`/api/sessions/${sessionId}/rating`, {
      method: 'POST',
      body: JSON.stringify({ rating, comment })
    }),
  getMessages: (sessionId, afterId = 0) =>
    request(`/api/sessions/${sessionId}/messages?afterId=${afterId}`)
};

export const attachmentsApi = {
  upload: (sessionId, file, extraFields = {}) =>
    uploadFile(`/api/sessions/${sessionId}/attachments`, file, extraFields),
  getAuthorizedUrl: (url, download = false) => {
    if (!url) return '';
    const { token } = getAuthStorage();
    const sep = url.includes('?') ? '&' : '?';
    const dlPart = download ? '&download=true' : '';
    return token ? `${url}${sep}token=${encodeURIComponent(token)}${dlPart}` : url;
  }
};

export const quickRepliesApi = {
  list: () => request('/api/quick-replies'),
  create: ({ shortcut, title, content }) =>
    request('/api/quick-replies', {
      method: 'POST',
      body: JSON.stringify({ shortcut, title, content })
    }),
  remove: (id) =>
    request(`/api/quick-replies/${id}`, {
      method: 'DELETE'
    })
};

export const monitorApi = {
  getConnections: () => request('/api/monitor/connections')
};

export const notificationsApi = {
  list: (limit = 30) => request(`/api/notifications?limit=${limit}`),
  markRead: (id) =>
    request(`/api/notifications/${id}/read`, {
      method: 'POST'
    }),
  markAllRead: () =>
    request('/api/notifications/read-all', {
      method: 'POST'
    })
};

export const projectsApi = {
  mine: () => request('/api/projects/mine')
};
