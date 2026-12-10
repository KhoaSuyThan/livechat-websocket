import { useCallback, useEffect, useRef, useState } from 'react';
import { sessionsApi } from '../services/api';
import { LiveChatWsClient } from '../services/wsClient';

const STATUS_RANK = { PENDING: 0, SENT: 1, DELIVERED: 2, READ: 3 };

function pickHigherStatus(a, b) {
  return (STATUS_RANK[b] || 0) > (STATUS_RANK[a] || 0) ? b : a;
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
 * Outbox, Reconnect Sync, Typing indicator va trang thai DELIVERED/READ
 */
export function useLiveChat(user, token) {
  const [sessions, setSessions] = useState([]);
  const [messagesBySession, setMessagesBySession] = useState({});
  const [typingBySession, setTypingBySession] = useState({});
  const [wsStatus, setWsStatus] = useState('DISCONNECTED');
  const [wsMeta, setWsMeta] = useState({ reconnectAttempts: 0, outboxCount: 0 });
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [logs, setLogs] = useState([]);
  const [unreadCounts, setUnreadCounts] = useState({});

  const wsClientRef = useRef(null);
  const activeSessionIdRef = useRef(null);
  const typingClearTimersRef = useRef({});
  const localTypingStopTimerRef = useRef({});
  const lastTypingSentAtRef = useRef({});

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
            msgType: 'TEXT',
            status: 'PENDING',
            createdAt: o.createdAt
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

  useEffect(() => {
    if (!user || !token) return;

    const client = new LiveChatWsClient({
      user,
      token,
      onStatusChange: (status, meta) => {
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
                  ? { ...s, lastMessage: msg.content, lastMessageAt: msg.createdAt }
                  : s
              )
            );
            // Xoa trang thai dang go khi doi phuong da gui tin xong
            if (msg.senderId !== user.id) {
              setTypingBySession((prev) => ({ ...prev, [msg.sessionId]: null }));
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
            setSessions((prev) => {
              if (prev.some((s) => s.id === created.id)) return prev;
              return [created, ...prev];
            });
            break;
          }

          case 'SESSION_ACCEPTED':
          case 'SESSION_CLOSED': {
            const updatedSession = packet.payload?.session;
            const sysMsg = packet.payload?.systemMessage;
            if (updatedSession) {
              setSessions((prev) => {
                const exists = prev.some((s) => s.id === updatedSession.id);
                if (!exists) return [updatedSession, ...prev];
                return prev.map((s) => (s.id === updatedSession.id ? updatedSession : s));
              });
            }
            if (sysMsg) {
              setMessagesBySession((prev) => ({
                ...prev,
                [sysMsg.sessionId]: mergeSessionMessages(prev[sysMsg.sessionId], [sysMsg], [])
              }));
            }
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

          default:
            break;
        }
      }
    });

    wsClientRef.current = client;
    client.connect();
    refreshSessions();

    return () => {
      Object.values(typingClearTimersRef.current).forEach(clearTimeout);
      Object.values(localTypingStopTimerRef.current).forEach(clearTimeout);
      client.disconnect();
      wsClientRef.current = null;
    };
  }, [user, token, refreshSessions, markLatestAsRead]);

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

  const sendMessage = useCallback((sessionId, content) => {
    if (!wsClientRef.current || !content.trim()) return;
    if (localTypingStopTimerRef.current[sessionId]) {
      clearTimeout(localTypingStopTimerRef.current[sessionId]);
      wsClientRef.current.sendTyping(sessionId, false);
      lastTypingSentAtRef.current[sessionId] = 0;
    }
    const localMsg = wsClientRef.current.sendChatMessage(sessionId, content.trim());
    setMessagesBySession((prev) => ({
      ...prev,
      [sessionId]: mergeSessionMessages(prev[sessionId], [], [localMsg])
    }));
  }, []);

  const toggleSimulateOffline = useCallback(() => {
    if (!wsClientRef.current) return;
    const next = !simulatedOffline;
    setSimulatedOffline(next);
    wsClientRef.current.setSimulatedOffline(next);
  }, [simulatedOffline]);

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
    refreshSessions,
    setActiveSessionId,
    notifyTyping,
    sendMessage
  };
}
