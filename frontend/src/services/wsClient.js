/**
 * Lop quan ly WebSocket thuan phia Client:
 * - Heartbeat PING/PONG moi 5 giay, timeout 15 giay
 * - Auto-Reconnect theo Exponential Backoff (1s -> 2s -> 4s -> 8s)
 * - Outbox Queue luu trong localStorage khi mat mang
 * - Tu dong gui SYNC_REQUEST kem lastServerMsgId khi ket noi lai
 */

function generateClientId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `cmsg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export class LiveChatWsClient {
  constructor({ user, token, onStatusChange, onPacket, onLogsChange }) {
    this.user = user;
    this.token = token;
    this.onStatusChange = onStatusChange;
    this.onPacket = onPacket;
    this.onLogsChange = onLogsChange;

    this.ws = null;
    this.status = 'DISCONNECTED';
    this.simulatedOffline = false;
    this.manuallyClosed = false;

    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.lastActivityAt = Date.now();
    this.lastRttMs = null;
    this.logs = [];
  }

  getOutboxKey() {
    return `livechat_outbox_${this.user.id}`;
  }

  getLastMsgIdKey() {
    return `livechat_last_msg_${this.user.id}`;
  }

  getLastServerMsgId() {
    const raw = localStorage.getItem(this.getLastMsgIdKey());
    const val = raw ? Number(raw) : 0;
    return Number.isFinite(val) ? val : 0;
  }

  updateLastServerMsgId(serverMsgId) {
    if (!serverMsgId) return;
    const current = this.getLastServerMsgId();
    if (serverMsgId > current) {
      localStorage.setItem(this.getLastMsgIdKey(), String(serverMsgId));
    }
  }

  getOutbox() {
    try {
      const raw = localStorage.getItem(this.getOutboxKey());
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  saveOutbox(items) {
    localStorage.setItem(this.getOutboxKey(), JSON.stringify(items));
  }

  addToOutbox(item) {
    const items = this.getOutbox();
    if (!items.some((x) => x.clientMsgId === item.clientMsgId)) {
      items.push(item);
      this.saveOutbox(items);
    }
  }

  removeFromOutbox(clientMsgId) {
    if (!clientMsgId) return;
    const items = this.getOutbox().filter((x) => x.clientMsgId !== clientMsgId);
    this.saveOutbox(items);
  }

  pushLog(direction, type, detail) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: new Date().toLocaleTimeString('vi-VN'),
      direction,
      type,
      detail
    };
    this.logs = [entry, ...this.logs].slice(0, 60);
    this.onLogsChange?.([...this.logs]);
  }

  setStatus(nextStatus) {
    this.status = nextStatus;
    this.onStatusChange?.(nextStatus, {
      reconnectAttempts: this.reconnectAttempts,
      outboxCount: this.getOutbox().length,
      rttMs: nextStatus === 'CONNECTED' ? this.lastRttMs : null
    });
  }

  buildWsUrl() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(this.token)}`;
  }

  connect() {
    if (this.manuallyClosed || this.simulatedOffline) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.clearTimers();
    this.setStatus(this.reconnectAttempts > 0 ? 'RECONNECTING' : 'CONNECTING');

    const url = this.buildWsUrl();
    this.pushLog('SYS', 'CONNECT', `Đang mở kết nối WebSocket (${this.reconnectAttempts > 0 ? `lần thử ${this.reconnectAttempts}` : 'ban đầu'})`);

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempts = 0;
      this.lastActivityAt = Date.now();
      this.setStatus('CONNECTED');
      this.pushLog('SYS', 'OPEN', 'Kết nối WebSocket thành công');

      // Gui SYNC_REQUEST ngay khi ket noi / ket noi lai de keo cac tin nhan bi lo
      const lastServerMsgId = this.getLastServerMsgId();
      this.sendRawPacket({
        type: 'SYNC_REQUEST',
        timestamp: new Date().toISOString(),
        payload: { lastServerMsgId }
      });

      // Gui ngay 1 goi PING de do do tre RTT (ms) tuc thi
      this.sendRawPacket({
        type: 'PING',
        timestamp: new Date().toISOString(),
        payload: { sentAtMs: Date.now(), lastRttMs: this.lastRttMs }
      });

      this.startHeartbeat();
    };

    ws.onmessage = (event) => {
      this.lastActivityAt = Date.now();
      let packet;
      try {
        packet = JSON.parse(event.data);
      } catch {
        return;
      }

      if (packet.serverMsgId) {
        this.updateLastServerMsgId(packet.serverMsgId);
      }

      if (packet.type === 'PONG') {
        const sentAtMs = packet.payload?.sentAtMs;
        if (typeof sentAtMs === 'number') {
          this.lastRttMs = Math.max(0, Date.now() - sentAtMs);
          this.pushLog('IN', 'PONG', `Heartbeat OK · RTT=${this.lastRttMs}ms`);
          this.setStatus(this.status);
        } else {
          this.pushLog('IN', 'PONG', 'Heartbeat OK');
        }
        return;
      }

      if (packet.type === 'ERROR') {
        const code = packet.payload?.code || 'ERROR';
        const message = packet.payload?.message || 'Lỗi xử lý gói tin';
        if (code === 'RATE_LIMITED' && packet.clientMsgId) {
          this.removeFromOutbox(packet.clientMsgId);
          this.setStatus(this.status);
        }
        this.pushLog('IN', 'ERROR', `${code}: ${message}`);
        this.onPacket?.(packet);
        return;
      }

      if (packet.type === 'MSG_ACK') {
        this.removeFromOutbox(packet.clientMsgId);
        this.pushLog('IN', 'MSG_ACK', `Server xác nhận clientMsgId=${packet.clientMsgId?.slice(0, 8)} -> id=${packet.serverMsgId}`);
        this.setStatus(this.status);
      } else if (packet.type === 'SYNC_RESPONSE') {
        const missed = packet.payload?.missedMessages || [];
        for (const m of missed) {
          this.updateLastServerMsgId(m.id);
        }
        this.pushLog('IN', 'SYNC_RESPONSE', `Đồng bộ ${missed.length} tin nhắn bị lỡ & trạng thái phiên`);
        // Sau khi dong bo lich su xong moi day cac tin nhan nam trong Outbox
        this.flushOutbox();
      } else {
        this.pushLog('IN', packet.type, packet.sessionId ? `session=${packet.sessionId}` : '');
      }

      this.onPacket?.(packet);
    };

    ws.onerror = () => {
      this.pushLog('SYS', 'ERROR', 'Lỗi luồng WebSocket');
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.clearTimers();
      this.ws = null;

      if (this.manuallyClosed) {
        this.setStatus('DISCONNECTED');
        return;
      }

      if (this.simulatedOffline) {
        this.setStatus('SIMULATED_OFFLINE');
        this.pushLog('SYS', 'SIMULATE_OFF', 'Đã ngắt WebSocket (chế độ giả lập rớt mạng)');
        return;
      }

      this.pushLog('SYS', 'CLOSED', 'Mất kết nối tới Server. Chuẩn bị kết nối lại...');
      this.scheduleReconnect();
    };
  }

  startHeartbeat() {
    this.pingTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

      // Neu qua 15 giay khong co phan hoi nao tu Server -> coi nhu mat mang am tham
      if (Date.now() - this.lastActivityAt > 15000) {
        this.pushLog('SYS', 'TIMEOUT', 'Quá 15s không nhận PONG -> đóng socket để Reconnect');
        this.ws.close();
        return;
      }

      this.sendRawPacket({
        type: 'PING',
        timestamp: new Date().toISOString(),
        payload: { sentAtMs: Date.now(), lastRttMs: this.lastRttMs }
      });
    }, 5000);
  }

  scheduleReconnect() {
    this.reconnectAttempts += 1;
    const delayMs = Math.min(8000, 1000 * Math.pow(2, this.reconnectAttempts - 1));
    this.setStatus('RECONNECTING');

    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delayMs);
  }

  clearTimers() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  sendRawPacket(packet) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(packet));
    if (packet.type !== 'PING') {
      this.pushLog('OUT', packet.type, packet.sessionId ? `session=${packet.sessionId}` : '');
    } else {
      this.pushLog('OUT', 'PING', 'Heartbeat check');
    }
    return true;
  }

  /**
   * Gui tin nhan chat (TEXT / IMAGE / FILE, kem Reply neu co):
   * Luon luu tam vao Outbox de dam bao khong mat tin khi mang chap chon.
   */
  sendChatMessage(sessionId, content, options = {}) {
    const clientMsgId = generateClientId();
    const msgType = options.msgType || 'TEXT';
    const replyToMsgId = options.replyToMsgId || null;
    const attachmentId = options.attachmentId || null;

    const outboxItem = {
      sessionId,
      clientMsgId,
      content,
      msgType,
      replyToMsgId,
      attachmentId,
      replyTo: options.replyTo || null,
      attachment: options.attachment || null,
      createdAt: new Date().toISOString()
    };

    this.addToOutbox(outboxItem);
    this.setStatus(this.status);

    const canSendNow = !this.simulatedOffline && this.ws && this.ws.readyState === WebSocket.OPEN;
    if (canSendNow) {
      this.sendRawPacket({
        type: 'CHAT_MSG',
        sessionId,
        senderId: this.user.id,
        senderName: this.user.fullName,
        clientMsgId,
        timestamp: outboxItem.createdAt,
        payload: {
          content,
          msgType,
          replyToMsgId,
          attachmentId
        }
      });
    } else {
      this.pushLog('OUT', 'OUTBOX_QUEUED', `Lưu tạm tin nhắn vào Outbox (${clientMsgId.slice(0, 8)})`);
    }

    return {
      id: null,
      localKey: clientMsgId,
      sessionId,
      senderId: this.user.id,
      senderName: this.user.fullName,
      senderRole: this.user.role,
      clientMsgId,
      content,
      msgType,
      status: 'PENDING',
      createdAt: outboxItem.createdAt,
      replyTo: options.replyTo || null,
      isRecalled: false,
      editedAt: null,
      attachment: options.attachment || null,
      reactions: []
    };
  }

  sendRecallMessage(sessionId, messageId, scope = 'EVERYONE') {
    if (!sessionId || !messageId) return false;
    return this.sendRawPacket({
      type: 'MSG_RECALL',
      sessionId,
      senderId: this.user.id,
      timestamp: new Date().toISOString(),
      payload: { messageId, scope }
    });
  }

  sendEditMessage(sessionId, messageId, content) {
    if (!sessionId || !messageId || !content?.trim()) return false;
    return this.sendRawPacket({
      type: 'MSG_EDIT',
      sessionId,
      senderId: this.user.id,
      timestamp: new Date().toISOString(),
      payload: { messageId, content: content.trim() }
    });
  }

  sendToggleReaction(sessionId, messageId, emoji) {
    if (!sessionId || !messageId || !emoji) return false;
    return this.sendRawPacket({
      type: 'MSG_REACTION',
      sessionId,
      senderId: this.user.id,
      timestamp: new Date().toISOString(),
      payload: { messageId, emoji }
    });
  }

  sendTogglePin(sessionId, messageId, isPinned) {
    if (!sessionId || !messageId) return false;
    return this.sendRawPacket({
      type: 'MSG_PIN',
      sessionId,
      senderId: this.user.id,
      timestamp: new Date().toISOString(),
      payload: typeof isPinned === 'boolean' ? { messageId, isPinned } : { messageId }
    });
  }

  sendTyping(sessionId, isTyping) {
    if (this.simulatedOffline || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.sendRawPacket({
      type: 'TYPING',
      sessionId,
      senderId: this.user.id,
      senderName: this.user.fullName,
      timestamp: new Date().toISOString(),
      payload: { isTyping }
    });
  }

  sendMarkRead(sessionId, lastReadMsgId) {
    if (!lastReadMsgId || this.simulatedOffline || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.sendRawPacket({
      type: 'MSG_READ',
      sessionId,
      senderId: this.user.id,
      timestamp: new Date().toISOString(),
      payload: { lastReadMsgId }
    });
  }

  flushOutbox() {
    if (this.simulatedOffline || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const items = this.getOutbox();
    if (items.length === 0) return;

    this.pushLog('SYS', 'OUTBOX_FLUSH', `Đang gửi lại ${items.length} tin nhắn từ Outbox...`);
    for (const item of items) {
      this.sendRawPacket({
        type: 'CHAT_MSG',
        sessionId: item.sessionId,
        senderId: this.user.id,
        senderName: this.user.fullName,
        clientMsgId: item.clientMsgId,
        timestamp: item.createdAt,
        payload: {
          content: item.content,
          msgType: item.msgType || 'TEXT',
          replyToMsgId: item.replyToMsgId || null,
          attachmentId: item.attachmentId || null
        }
      });
    }
  }

  setSimulatedOffline(offline) {
    this.simulatedOffline = offline;
    if (offline) {
      this.clearTimers();
      this.setStatus('SIMULATED_OFFLINE');
      if (this.ws) {
        this.ws.close();
      }
    } else {
      this.reconnectAttempts = 0;
      this.pushLog('SYS', 'SIMULATE_ON', 'Khôi phục kết nối mạng -> thực hiện Reconnect & Sync');
      this.connect();
    }
  }

  disconnect() {
    this.manuallyClosed = true;
    this.clearTimers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
