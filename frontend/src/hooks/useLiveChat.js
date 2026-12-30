import { useCallback, useEffect, useRef, useState } from 'react';
import { notificationsApi, sessionsApi } from '../services/api';
import { LiveChatWsClient } from '../services/wsClient';
import { getSoundEnabled, playNotificationSound, setSoundEnabled } from '../utils/sound';
import { loadUserDrafts, saveUserDrafts } from '../utils/drafts';
import { useToast } from '../context/ToastContext';
import {
  CHAT_THEMES,
  CHAT_WALLPAPERS,
  clearLegacyDarkMode,
  getStoredThemeId,
  getStoredWallpaperId,
  setStoredThemeId,
  setStoredWallpaperId
} from '../utils/theme';

const STATUS_RANK = { PENDING: 0, SENT: 1, DELIVERED: 2, READ: 3 };

function pickHigherStatus(a, b) {
  return (STATUS_RANK[b] || 0) > (STATUS_RANK[a] || 0) ? b : a;
}

function formatPreviewText(msg) {
  if (!msg) return '';
  if (msg.isRecalled) return 'Tin nhắn đã được thu hồi';
  if (msg.msgType === 'IMAGE') return msg.content ? `[Hình ảnh] ${msg.content}` : '[Hình ảnh]';
  if (msg.msgType === 'FILE') return msg.content ? `[Tệp] ${msg.content}` : '[Tệp đính kèm]';
  if (msg.msgType === 'VOICE') return '[Tin nhắn thoại]';
  if (msg.msgType === 'VIDEO') return msg.content ? `[Video] ${msg.content}` : '[Video]';
  return msg.content;
}

function mergeSessionMessages(currentList = [], incomingList = [], outboxList = []) {
  const byServerId = new Map();
  const byClientId = new Map();

  for (const m of [...currentList, ...incomingList]) {
    if (m.id) {
      const existing = byServerId.get(m.id);
      const merged = existing
        ? { ...existing, ...m, status: pickHigherStatus(existing.status, m.status) }
        : m;
      byServerId.set(m.id, merged);
      if (merged.clientMsgId) byClientId.set(merged.clientMsgId, merged);
    }
  }

  const pendingList = [];
  const seenPending = new Set();

  for (const m of [...currentList, ...outboxList]) {
    if (!m.id && m.clientMsgId && !byClientId.has(m.clientMsgId) && !seenPending.has(m.clientMsgId)) {
      seenPending.add(m.clientMsgId);
      pendingList.push(m);
    }
  }

  const confirmed = Array.from(byServerId.values()).sort((a, b) => a.id - b.id);
  pendingList.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  return [...confirmed, ...pendingList];
}

/**
 * Custom hook quan ly chung trang thai phien chat, tin nhan, WebSocket,
 * Outbox, Reconnect Sync, Typing, Thu hoi/Sua/Reaction, Am thanh & Badge tieu de tab
 */
export function useLiveChat(user, token, onSelfProfileUpdated) {
  const [sessions, setSessions] = useState([]);
  const [messagesBySession, setMessagesBySession] = useState({});
  const [typingBySession, setTypingBySession] = useState({});
  const [wsStatus, setWsStatus] = useState('DISCONNECTED');
  const [wsMeta, setWsMeta] = useState({ reconnectAttempts: 0, outboxCount: 0 });
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [logs, setLogs] = useState([]);
  const [unreadCounts, setUnreadCounts] = useState({});
  const [notifications, setNotifications] = useState([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [draftsBySession, setDraftsBySession] = useState(() => loadUserDrafts(user?.id));
  const [soundEnabled, setSoundEnabledState] = useState(() => getSoundEnabled());
  const [chatThemeId, setChatThemeIdState] = useState(() => getStoredThemeId());
  const [wallpaperId, setWallpaperIdState] = useState(() => getStoredWallpaperId());

  const userRef = useRef(user);
  const tokenRef = useRef(token);
  const onSelfProfileUpdatedRef = useRef(onSelfProfileUpdated);
  userRef.current = user;
  tokenRef.current = token;
  onSelfProfileUpdatedRef.current = onSelfProfileUpdated;

  useEffect(() => {
    clearLegacyDarkMode();
  }, []);

  useEffect(() => {
    setDraftsBySession(loadUserDrafts(user?.id));
  }, [user?.id]);

  const { showToast } = useToast();
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const wsClientRef = useRef(null);
  const activeSessionIdRef = useRef(null);
  const hasConnectedOnceRef = useRef(false);
  const prevWsStatusRef = useRef('DISCONNECTED');
  const typingClearTimersRef = useRef({});
  const localTypingStopTimerRef = useRef({});
  const lastTypingSentAtRef = useRef({});

  // Cap nhat so tin chua doc / thong bao chua doc tren tieu de tab trinh duyet
  useEffect(() => {
    const unreadSum = Object.values(unreadCounts).reduce((sum, n) => sum + (n || 0), 0);
    const notifSum = user?.role === 'AGENT' ? unreadNotificationCount : 0;
    const total = unreadSum + notifSum;
    document.title = total > 0 ? `(${total}) IT Outsource Support` : 'IT Outsource Support';
    return () => {
      document.title = 'IT Outsource Support';
    };
  }, [unreadCounts, unreadNotificationCount, user?.role]);

  const markLatestAsRead = useCallback(
    (sessionId, msgs) => {
      if (!sessionId || !wsClientRef.current || !msgs || msgs.length === 0) return;
      const otherMsgs = msgs.filter((m) => m.id && m.senderId !== user.id && m.status !== 'READ');
      if (otherMsgs.length === 0) return;
      const maxId = Math.max(...otherMsgs.map((m) => m.id));
      if (maxId > 0) {
        wsClientRef.current.sendMarkRead(sessionId, maxId);
      }
    },
    [user.id]
  );

  const loadSessionMessages = useCallback(
    async (sessionId) => {
      if (!sessionId || !wsClientRef.current) return;
      try {
        const serverMsgs = await sessionsApi.getMessages(sessionId);
        const outbox = wsClientRef.current
          .getOutbox()
          .filter((o) => o.sessionId === sessionId)
          .map((o) => ({
            id: null,
            localKey: o.clientMsgId,
            sessionId: o.sessionId,
            senderId: user.id,
            senderName: user.fullName,
            senderRole: user.role,
            clientMsgId: o.clientMsgId,
            content: o.content,
            msgType: o.msgType || 'TEXT',
            status: 'PENDING',
            createdAt: o.createdAt,
            replyTo: o.replyTo || null,
            isRecalled: false,
            editedAt: null,
            attachment: o.attachment || null,
            reactions: []
          }));

        for (const m of serverMsgs) {
          wsClientRef.current.updateLastServerMsgId(m.id);
        }

        setMessagesBySession((prev) => ({
          ...prev,
          [sessionId]: mergeSessionMessages(prev[sessionId], serverMsgs, outbox)
        }));

        if (activeSessionIdRef.current === sessionId) {
          markLatestAsRead(sessionId, serverMsgs);
        }
      } catch {
        // Bo qua neu mat mang tam thoi luc load lich su
      }
    },
    [user.id, user.fullName, user.role, markLatestAsRead]
  );

  const refreshSessions = useCallback(async () => {
    try {
      const list = await sessionsApi.list();
      setSessions(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (userRef.current?.role !== 'AGENT') return;
    try {
      const data = await notificationsApi.list(30);
      setNotifications(data?.items || []);
      setUnreadNotificationCount(data?.unreadCount || 0);
    } catch {
      // Bo qua neu tam mat ket noi
    }
  }, []);

  useEffect(() => {
    const currentUser = userRef.current;
    const currentToken = tokenRef.current;
    if (!currentUser || !currentToken) return;

    const client = new LiveChatWsClient({
      user: currentUser,
      token: currentToken,
      onStatusChange: (status, meta) => {
        const prevStatus = prevWsStatusRef.current;
        prevWsStatusRef.current = status;
        if (status === 'CONNECTED') {
          if (hasConnectedOnceRef.current && prevStatus !== 'CONNECTED') {
            showToastRef.current?.('Đã kết nối lại máy chủ thành công', 'success');
          }
          hasConnectedOnceRef.current = true;
        }
        setWsStatus(status);
        setWsMeta(meta);
      },
      onLogsChange: setLogs,
      onPacket: (packet) => {
        switch (packet.type) {
          case 'CHAT_MSG': {
            const msg = packet.payload;
            if (!msg) return;
            setMessagesBySession((prev) => ({
              ...prev,
              [msg.sessionId]: mergeSessionMessages(prev[msg.sessionId], [msg], [])
            }));
            setSessions((prev) =>
              prev.map((s) =>
                s.id === msg.sessionId
                  ? { ...s, lastMessage: formatPreviewText(msg), lastMessageAt: msg.createdAt }
                  : s
              )
            );
            if (msg.senderId !== user.id) {
              setTypingBySession((prev) => ({ ...prev, [msg.sessionId]: null }));
              playNotificationSound('message');
              if (activeSessionIdRef.current === msg.sessionId) {
                if (msg.id) {
                  wsClientRef.current?.sendMarkRead(msg.sessionId, msg.id);
                }
              } else {
                setUnreadCounts((prev) => ({
                  ...prev,
                  [msg.sessionId]: (prev[msg.sessionId] || 0) + 1
                }));
              }
            }
            break;
          }

          case 'MSG_ACK': {
            const ackStatus = packet.payload?.status || 'SENT';
            setMessagesBySession((prev) => {
              const list = prev[packet.sessionId];
              if (!list) return prev;
              return {
                ...prev,
                [packet.sessionId]: list.map((m) =>
                  m.clientMsgId && m.clientMsgId === packet.clientMsgId
                    ? { ...m, id: packet.serverMsgId, status: pickHigherStatus(m.status, ackStatus) }
                    : m
                )
              };
            });
            break;
          }

          case 'MSG_STATUS_UPDATE': {
            const { sessionId, upToMsgId, status } = packet.payload || {};
            if (!sessionId || !upToMsgId || !status) return;
            setMessagesBySession((prev) => {
              const list = prev[sessionId];
              if (!list) return prev;
              return {
                ...prev,
                [sessionId]: list.map((m) =>
                  m.id && m.senderId === user.id && m.id <= upToMsgId
                    ? { ...m, status: pickHigherStatus(m.status, status) }
                    : m
                )
              };
            });
            break;
          }

          case 'MSG_RECALL': {
            const { sessionId, messageId, scope = 'EVERYONE' } = packet.payload || {};
            if (!sessionId || !messageId) return;

            if (scope === 'SELF') {
              setMessagesBySession((prev) => {
                const list = prev[sessionId];
                if (!list) return prev;
                const filtered = list.filter((m) => m.id !== messageId);
                const latest = filtered.length > 0 ? filtered[filtered.length - 1] : null;
                setSessions((prevSessions) =>
                  prevSessions.map((s) =>
                    s.id === sessionId
                      ? {
                          ...s,
                          lastMessage: latest ? formatPreviewText(latest) : null,
                          lastMessageAt: latest ? latest.createdAt : s.createdAt
                        }
                      : s
                  )
                );
                return {
                  ...prev,
                  [sessionId]: filtered
                };
              });
              break;
            }

            setMessagesBySession((prev) => {
              const list = prev[sessionId];
              if (!list) return prev;
              const updated = list.map((m) => {
                if (m.id === messageId) {
                  return {
                    ...m,
                    isRecalled: true,
                    isPinned: false,
                    content: '',
                    attachment: null
                  };
                }
                if (m.replyTo && m.replyTo.id === messageId) {
                  return {
                    ...m,
                    replyTo: {
                      ...m.replyTo,
                      isRecalled: true,
                      content: 'Tin nhắn đã được thu hồi'
                    }
                  };
                }
                return m;
              });
              const lastMsg = updated.length > 0 ? updated[updated.length - 1] : null;
              if (lastMsg && lastMsg.id === messageId) {
                setSessions((prevSessions) =>
                  prevSessions.map((s) =>
                    s.id === sessionId ? { ...s, lastMessage: 'Tin nhắn đã được thu hồi' } : s
                  )
                );
              }
              return {
                ...prev,
                [sessionId]: updated
              };
            });
            break;
          }

          case 'MSG_EDIT': {
            const { sessionId, messageId, content, editedAt } = packet.payload || {};
            if (!sessionId || !messageId) return;
            setMessagesBySession((prev) => {
              const list = prev[sessionId];
              if (!list) return prev;
              return {
                ...prev,
                [sessionId]: list.map((m) => {
                  if (m.id === messageId) {
                    return { ...m, content, editedAt };
                  }
                  if (m.replyTo && m.replyTo.id === messageId) {
                    return { ...m, replyTo: { ...m.replyTo, content } };
                  }
                  return m;
                })
              };
            });
            break;
          }

          case 'MSG_REACTION': {
            const { sessionId, messageId, reactions } = packet.payload || {};
            if (!sessionId || !messageId) return;
            setMessagesBySession((prev) => {
              const list = prev[sessionId];
              if (!list) return prev;
              return {
                ...prev,
                [sessionId]: list.map((m) =>
                  m.id === messageId ? { ...m, reactions: reactions || [] } : m
                )
              };
            });
            break;
          }

          case 'MSG_PIN': {
            const { sessionId, messageId, isPinned } = packet.payload || {};
            if (!sessionId || !messageId) return;
            setMessagesBySession((prev) => {
              const list = prev[sessionId];
              if (!list) return prev;
              return {
                ...prev,
                [sessionId]: list.map((m) =>
                  m.id === messageId ? { ...m, isPinned: Boolean(isPinned) } : m
                )
              };
            });
            break;
          }

          case 'TYPING': {
            const sid = packet.sessionId;
            if (!sid) return;
            const isTyping = Boolean(packet.payload?.isTyping);
            const senderName = packet.payload?.senderName || packet.senderName || 'Đối phương';

            if (typingClearTimersRef.current[sid]) {
              clearTimeout(typingClearTimersRef.current[sid]);
              delete typingClearTimersRef.current[sid];
            }

            if (isTyping) {
              setTypingBySession((prev) => ({ ...prev, [sid]: senderName }));
              typingClearTimersRef.current[sid] = setTimeout(() => {
                setTypingBySession((prev) => ({ ...prev, [sid]: null }));
              }, 3500);
            } else {
              setTypingBySession((prev) => ({ ...prev, [sid]: null }));
            }
            break;
          }

          case 'SYNC_RESPONSE': {
            const syncedSessions = packet.payload?.sessions || [];
            const missedMessages = packet.payload?.missedMessages || [];

            if (syncedSessions.length > 0) {
              setSessions((prev) => {
                const map = new Map(prev.map((s) => [s.id, s]));
                for (const s of syncedSessions) {
                  map.set(s.id, s);
                }
                return Array.from(map.values()).sort(
                  (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
                );
              });
            }

            if (missedMessages.length > 0) {
              setMessagesBySession((prev) => {
                const next = { ...prev };
                const grouped = new Map();
                for (const m of missedMessages) {
                  if (!grouped.has(m.sessionId)) grouped.set(m.sessionId, []);
                  grouped.get(m.sessionId).push(m);
                }
                for (const [sid, msgs] of grouped.entries()) {
                  next[sid] = mergeSessionMessages(next[sid], msgs, []);
                  if (activeSessionIdRef.current === sid) {
                    markLatestAsRead(sid, msgs);
                  }
                }
                return next;
              });
            }
            break;
          }

          case 'SESSION_CREATED': {
            const created = packet.payload;
            if (!created) return;
            if (userRef.current?.role === 'AGENT') {
              const deptCode = created.department || 'DEV';
              playNotificationSound('session');
              showToastRef.current?.(
                `[${deptCode}] Khách hàng ${created.customerName} vừa vào hàng đợi (#${created.id})`,
                'info',
                4000
              );
            }
            setSessions((prev) => {
              if (prev.some((s) => s.id === created.id)) return prev;
              return [created, ...prev];
            });
            break;
          }

          case 'SESSION_ACCEPTED':
          case 'SESSION_ASSIGNED':
          case 'SESSION_TRANSFERRED':
          case 'SESSION_CLOSED': {
            const updatedSession = packet.payload?.session;
            const sysMsg = packet.payload?.systemMessage;
            const botMsg = packet.payload?.botMessage;

            if (packet.type === 'SESSION_ASSIGNED' && updatedSession) {
              if (userRef.current?.role === 'CUSTOMER') {
                showToastRef.current?.(
                  `Đã phân công ${updatedSession.agentName || 'nhân viên'} (${updatedSession.department || ''}) hỗ trợ phiên #${updatedSession.id}`,
                  'success',
                  4200
                );
              }
            }
            if (
              packet.type === 'SESSION_ACCEPTED' &&
              updatedSession &&
              userRef.current?.role === 'CUSTOMER'
            ) {
              showToastRef.current?.(
                `Nhân viên ${updatedSession.agentName || 'hỗ trợ'} đã tiếp nhận phiên #${updatedSession.id}`,
                'success',
                4000
              );
            }
            if (packet.type === 'SESSION_TRANSFERRED' && updatedSession) {
              const deptCode = updatedSession.department || 'DEV';
              if (userRef.current?.role === 'CUSTOMER') {
                showToastRef.current?.(
                  `Phiên #${updatedSession.id} đã chuyển sang ${deptCode} (${updatedSession.agentName || 'nhân viên mới'})`,
                  'info',
                  4000
                );
              }
            }

            if (updatedSession) {
              setSessions((prev) => {
                // Neu la AGENT va phien vua chuyen/giao cho nguoi khac -> go khoi danh sach phien cua minh
                if (
                  userRef.current?.role === 'AGENT' &&
                  updatedSession.agentId &&
                  updatedSession.agentId !== userRef.current.id
                ) {
                  return prev.filter((s) => s.id !== updatedSession.id);
                }
                const exists = prev.some((s) => s.id === updatedSession.id);
                if (!exists) return [updatedSession, ...prev];
                return prev.map((s) => (s.id === updatedSession.id ? updatedSession : s));
              });
            }

            const incomingExtras = [sysMsg, botMsg].filter(Boolean);
            if (incomingExtras.length > 0) {
              const sid = incomingExtras[0].sessionId;
              setMessagesBySession((prev) => ({
                ...prev,
                [sid]: mergeSessionMessages(prev[sid], incomingExtras, [])
              }));
            }
            break;
          }

          case 'SESSION_UPDATED': {
            const payload = packet.payload || {};
            if (payload.session) {
              const updatedSession = payload.session;
              setSessions((prev) => {
                const exists = prev.some((s) => s.id === updatedSession.id);
                if (!exists) return [updatedSession, ...prev];
                return prev.map((s) => (s.id === updatedSession.id ? updatedSession : s));
              });
            } else if (payload.sessionId) {
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === payload.sessionId
                    ? {
                        ...s,
                        ...(typeof payload.botActive === 'boolean' ? { botActive: payload.botActive } : {}),
                        ...(payload.status ? { status: payload.status } : {})
                      }
                    : s
                )
              );
            }
            const extras = [payload.systemMessage, payload.botMessage].filter(Boolean);
            if (extras.length > 0) {
              const sid = extras[0].sessionId;
              setMessagesBySession((prev) => ({
                ...prev,
                [sid]: mergeSessionMessages(prev[sid], extras, [])
              }));
            }
            break;
          }

          case 'QUEUE_UPDATED': {
            const positions = packet.payload?.positions || [];
            if (positions.length === 0) break;
            const posMap = new Map(positions.map((p) => [p.sessionId, p.queuePosition]));
            setSessions((prev) =>
              prev.map((s) =>
                posMap.has(s.id) ? { ...s, queuePosition: posMap.get(s.id) } : s
              )
            );
            break;
          }

          case 'SESSION_DELETED': {
            const deletedId = packet.payload?.sessionId ?? packet.sessionId;
            if (!deletedId) return;
            setSessions((prev) => prev.filter((s) => s.id !== deletedId));
            setMessagesBySession((prev) => {
              if (!prev[deletedId]) return prev;
              const next = { ...prev };
              delete next[deletedId];
              return next;
            });
            setUnreadCounts((prev) => {
              if (!prev[deletedId]) return prev;
              const next = { ...prev };
              delete next[deletedId];
              return next;
            });
            setNotifications((prev) => prev.filter((n) => n.sessionId !== deletedId));
            break;
          }

          case 'NOTIFICATION_NEW': {
            const notif = packet.payload;
            if (!notif) return;
            setNotifications((prev) => {
              if (prev.some((n) => n.id === notif.id)) return prev;
              return [notif, ...prev].slice(0, 50);
            });
            setUnreadNotificationCount((c) => c + 1);
            playNotificationSound('session');
            showToastRef.current?.(`${notif.title}: ${notif.body}`, 'info', 5000);
            break;
          }

          case 'SESSION_RATED': {
            const ratedSession = packet.payload;
            if (!ratedSession) return;
            setSessions((prev) =>
              prev.map((s) => (s.id === ratedSession.id ? ratedSession : s))
            );
            break;
          }

          case 'PRESENCE_UPDATE': {
            const { userId, role, isOnline } = packet.payload || {};
            if (!userId) return;
            setSessions((prev) =>
              prev.map((s) => {
                if (role === 'CUSTOMER' && s.customerId === userId) {
                  return { ...s, customerOnline: isOnline };
                }
                if (role === 'AGENT' && s.agentId === userId) {
                  return { ...s, agentOnline: isOnline };
                }
                return s;
              })
            );
            break;
          }

          case 'PROFILE_UPDATED': {
            const { userId, fullName, avatarUrl } = packet.payload || {};
            if (!userId) return;

            setSessions((prev) =>
              prev.map((s) => {
                let next = s;
                if (s.customerId === userId) {
                  next = { ...next, customerName: fullName, customerAvatarUrl: avatarUrl };
                }
                if (s.agentId === userId) {
                  next = { ...next, agentName: fullName, agentAvatarUrl: avatarUrl };
                }
                return next;
              })
            );

            setMessagesBySession((prev) => {
              const nextMap = {};
              for (const [sid, list] of Object.entries(prev)) {
                nextMap[sid] = (list || []).map((m) => {
                  let updated = m;
                  if (m.senderId === userId) {
                    updated = { ...updated, senderName: fullName, senderAvatarUrl: avatarUrl };
                  }
                  if (m.replyTo && m.replyTo.id) {
                    const targetOrig = (list || []).find((x) => x.id === m.replyTo.id);
                    if (targetOrig && targetOrig.senderId === userId) {
                      updated = {
                        ...updated,
                        replyTo: { ...m.replyTo, senderName: fullName }
                      };
                    }
                  }
                  return updated;
                });
              }
              return nextMap;
            });

            if (userRef.current?.id === userId) {
              onSelfProfileUpdatedRef.current?.({ fullName, avatarUrl }, null);
            }
            break;
          }

          case 'ERROR': {
            const errCode = packet.payload?.code;
            const errMsg = packet.payload?.message || 'Không thể xử lý gói tin.';
            if (errCode === 'RATE_LIMITED') {
              showToastRef.current?.(errMsg, 'warning', 4500);
              if (packet.sessionId && packet.clientMsgId) {
                setMessagesBySession((prev) => {
                  const list = prev[packet.sessionId];
                  if (!list) return prev;
                  return {
                    ...prev,
                    [packet.sessionId]: list.filter(
                      (m) => !(m.clientMsgId === packet.clientMsgId && !m.id)
                    )
                  };
                });
              }
            }
            break;
          }

          default:
            break;
        }
      }
    });

    wsClientRef.current = client;
    client.connect();
    refreshSessions();
    refreshNotifications();

    return () => {
      Object.values(typingClearTimersRef.current).forEach(clearTimeout);
      Object.values(localTypingStopTimerRef.current).forEach(clearTimeout);
      client.disconnect();
      wsClientRef.current = null;
    };
  }, [user?.id, refreshSessions, refreshNotifications, markLatestAsRead]);

  const setActiveSessionId = useCallback(
    (sessionId) => {
      activeSessionIdRef.current = sessionId;
      if (sessionId) {
        setUnreadCounts((prev) => ({ ...prev, [sessionId]: 0 }));
        loadSessionMessages(sessionId);
      }
    },
    [loadSessionMessages]
  );

  const notifyTyping = useCallback((sessionId) => {
    if (!sessionId || !wsClientRef.current) return;
    const now = Date.now();
    if (!lastTypingSentAtRef.current[sessionId] || now - lastTypingSentAtRef.current[sessionId] > 1500) {
      wsClientRef.current.sendTyping(sessionId, true);
      lastTypingSentAtRef.current[sessionId] = now;
    }

    if (localTypingStopTimerRef.current[sessionId]) {
      clearTimeout(localTypingStopTimerRef.current[sessionId]);
    }
    localTypingStopTimerRef.current[sessionId] = setTimeout(() => {
      wsClientRef.current?.sendTyping(sessionId, false);
      lastTypingSentAtRef.current[sessionId] = 0;
    }, 2200);
  }, []);

  const sendMessage = useCallback((sessionId, content, options = {}) => {
    if (!wsClientRef.current) return;
    const msgType = options.msgType || 'TEXT';
    const text = (content || '').trim();
    if (msgType === 'TEXT' && !text) return;

    if (localTypingStopTimerRef.current[sessionId]) {
      clearTimeout(localTypingStopTimerRef.current[sessionId]);
      wsClientRef.current.sendTyping(sessionId, false);
      lastTypingSentAtRef.current[sessionId] = 0;
    }
    const localMsg = wsClientRef.current.sendChatMessage(sessionId, text, options);
    setMessagesBySession((prev) => ({
      ...prev,
      [sessionId]: mergeSessionMessages(prev[sessionId], [], [localMsg])
    }));
  }, []);

  const recallMessage = useCallback((sessionId, messageId, scope = 'EVERYONE') => {
    wsClientRef.current?.sendRecallMessage(sessionId, messageId, scope);
  }, []);

  const editMessage = useCallback((sessionId, messageId, content) => {
    wsClientRef.current?.sendEditMessage(sessionId, messageId, content);
  }, []);

  const toggleReaction = useCallback((sessionId, messageId, emoji) => {
    wsClientRef.current?.sendToggleReaction(sessionId, messageId, emoji);
  }, []);

  const togglePin = useCallback((sessionId, messageId, isPinned) => {
    wsClientRef.current?.sendTogglePin(sessionId, messageId, isPinned);
  }, []);

  const setChatTheme = useCallback((themeId) => {
    if (!CHAT_THEMES[themeId]) return;
    setStoredThemeId(themeId);
    setChatThemeIdState(themeId);
  }, []);

  const setWallpaper = useCallback((id) => {
    if (!CHAT_WALLPAPERS[id]) return;
    setStoredWallpaperId(id);
    setWallpaperIdState(id);
  }, []);

  const setSessionDraft = useCallback((sessionId, value) => {
    if (!sessionId) return;
    const text = typeof value === 'string' ? value : '';
    setDraftsBySession((prev) => {
      const current = prev[sessionId] || '';
      if (current === text) return prev;
      const next = { ...prev };
      if (text.length > 0) {
        next[sessionId] = text;
      } else {
        delete next[sessionId];
      }
      saveUserDrafts(userRef.current?.id, next);
      return next;
    });
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabledState((prev) => {
      const next = !prev;
      setSoundEnabled(next);
      return next;
    });
  }, []);

  const toggleSimulateOffline = useCallback(() => {
    if (!wsClientRef.current) return;
    const next = !simulatedOffline;
    setSimulatedOffline(next);
    wsClientRef.current.setSimulatedOffline(next);
    if (next) {
      showToastRef.current?.('Đang giả lập rớt mạng — tin nhắn mới sẽ lưu vào Outbox', 'warning', 3800);
    } else {
      showToastRef.current?.('Đang kết nối lại mạng & đồng bộ tin nhắn...', 'info', 2500);
    }
  }, [simulatedOffline]);

  const markNotificationRead = useCallback(async (notificationId) => {
    if (!notificationId) return;
    setNotifications((prev) => {
      const target = prev.find((n) => n.id === notificationId);
      if (target && !target.isRead) {
        setUnreadNotificationCount((c) => Math.max(0, c - 1));
      }
      return prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n));
    });
    try {
      await notificationsApi.markRead(notificationId);
    } catch {
      // Bo qua loi mang tam thoi
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadNotificationCount(0);
    try {
      await notificationsApi.markAllRead();
    } catch {
      // Bo qua loi mang tam thoi
    }
  }, []);

  return {
    sessions,
    setSessions,
    messagesBySession,
    typingBySession,
    wsStatus,
    wsMeta,
    simulatedOffline,
    toggleSimulateOffline,
    logs,
    unreadCounts,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    draftsBySession,
    setSessionDraft,
    soundEnabled,
    toggleSound,
    chatTheme: CHAT_THEMES[chatThemeId] || CHAT_THEMES.indigo,
    chatThemeId,
    setChatTheme,
    chatWallpaper: CHAT_WALLPAPERS[wallpaperId] || CHAT_WALLPAPERS.cloud_pastel,
    wallpaperId,
    setWallpaper,
    refreshSessions,
    setActiveSessionId,
    notifyTyping,
    sendMessage,
    recallMessage,
    editMessage,
    toggleReaction,
    togglePin
  };
}
