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

export const authApi = {
  login: (username, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    }),
  register: (username, password, fullName, role) =>
    request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, fullName, role })
    }),
  me: () => request('/api/auth/me')
};

export const sessionsApi = {
  list: () => request('/api/sessions'),
  create: (initialMessage) =>
    request('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ initialMessage })
    }),
  accept: (sessionId) =>
    request(`/api/sessions/${sessionId}/accept`, {
      method: 'POST'
    }),
  close: (sessionId) =>
    request(`/api/sessions/${sessionId}/close`, {
      method: 'POST'
    }),
  getMessages: (sessionId, afterId = 0) =>
    request(`/api/sessions/${sessionId}/messages?afterId=${afterId}`)
};

export const monitorApi = {
  getConnections: () => request('/api/monitor/connections')
};
