import { useEffect, useState } from 'react';
import { Send, PlusCircle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { sessionsApi } from '../services/api';
import { useLiveChat } from '../hooks/useLiveChat';
import ConnectionStatusBar from '../components/ConnectionStatusBar';
import ChatMessageList from '../components/ChatMessageList';
import NetworkLogPanel from '../components/NetworkLogPanel';

export default function CustomerChatPage({ user, token, onLogout }) {
  const {
    sessions,
    setSessions,
    messagesBySession,
    typingBySession,
    wsStatus,
    wsMeta,
    simulatedOffline,
    toggleSimulateOffline,
    logs,
    setActiveSessionId,
    notifyTyping,
    sendMessage
  } = useLiveChat(user, token);

  const [selectedId, setSelectedId] = useState(null);
  const [inputText, setInputText] = useState('');
  const [initialQuestion, setInitialQuestion] = useState('');
  const [creating, setCreating] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  // Tu dong chon phien dang mo hoac phien moi nhat cua khach hang
  useEffect(() => {
    if (sessions.length === 0) return;
    if (!selectedId || !sessions.some((s) => s.id === selectedId)) {
      const openSession = sessions.find((s) => s.status !== 'CLOSED') || sessions[0];
      setSelectedId(openSession.id);
    }
  }, [sessions, selectedId]);

  useEffect(() => {
    setActiveSessionId(selectedId);
  }, [selectedId, setActiveSessionId]);

  const activeSession = sessions.find((s) => s.id === selectedId) || null;
  const hasOpenSession = sessions.some((s) => s.status !== 'CLOSED');

  const handleCreateSession = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await sessionsApi.create(initialQuestion.trim() || null);
      setSessions((prev) => {
        if (prev.some((s) => s.id === created.id)) return prev;
        return [created, ...prev];
      });
      setSelectedId(created.id);
      setInitialQuestion('');
    } finally {
      setCreating(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    if (!activeSession || activeSession.status === 'CLOSED' || !inputText.trim()) return;
    sendMessage(activeSession.id, inputText);
    setInputText('');
  };

  const handleCloseSession = async () => {
    if (!activeSession || activeSession.status === 'CLOSED') return;
    const closed = await sessionsApi.close(activeSession.id);
    setSessions((prev) => prev.map((s) => (s.id === closed.id ? closed : s)));
  };

  const renderStatusBadge = (s) => {
    if (s.status === 'WAITING') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
          <Clock className="w-3 h-3" /> Đang chờ
        </span>
      );
    }
    if (s.status === 'ACTIVE') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
          <CheckCircle2 className="w-3 h-3" /> Đang hỗ trợ
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-slate-200 px-2 py-0.5 rounded-full">
        <XCircle className="w-3 h-3" /> Đã đóng
      </span>
    );
  };

  return (
    <div className="h-screen flex flex-col bg-slate-100">
      <ConnectionStatusBar
        user={user}
        wsStatus={wsStatus}
        wsMeta={wsMeta}
        simulatedOffline={simulatedOffline}
        onToggleSimulateOffline={toggleSimulateOffline}
        showLogs={showLogs}
        onToggleLogs={() => setShowLogs((v) => !v)}
        onLogout={onLogout}
      />

      <div className="flex-1 flex min-h-0">
        {/* Cot trai: Danh sach cac phien ho tro cua khach */}
        <aside className="w-72 bg-white border-r border-slate-200 flex flex-col shrink-0">
          <div className="p-3 border-b border-slate-200">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Phiên hỗ trợ của bạn
            </h2>
            {!hasOpenSession && (
              <form onSubmit={handleCreateSession} className="space-y-2">
                <input
                  type="text"
                  value={initialQuestion}
                  onChange={(e) => setInitialQuestion(e.target.value)}
                  placeholder="Nội dung cần hỗ trợ (tùy chọn)..."
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                >
                  <PlusCircle className="w-4 h-4" />
                  {creating ? 'Đang tạo phiên...' : 'Bắt đầu phiên hỗ trợ mới'}
                </button>
              </form>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {sessions.length === 0 && (
              <div className="p-4 text-xs text-slate-400 text-center">
                Bạn chưa có phiên hỗ trợ nào. Hãy tạo phiên mới ở trên.
              </div>
            )}
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                className={`w-full text-left p-3 transition hover:bg-slate-50 ${
                  selectedId === s.id ? 'bg-indigo-50/70 border-l-4 border-indigo-600' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-slate-800">Phiên #{s.id}</span>
                  {renderStatusBadge(s)}
                </div>
                <div className="text-xs text-slate-600 truncate">
                  {s.agentName ? `NV: ${s.agentName}` : 'Chưa có nhân viên tiếp nhận'}
                </div>
                {s.lastMessage && (
                  <div className="text-[11px] text-slate-400 truncate mt-1">{s.lastMessage}</div>
                )}
              </button>
            ))}
          </div>
        </aside>

        {/* Khung chat chinh */}
        <main className="flex-1 flex flex-col min-w-0 bg-white">
          {!activeSession ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 p-6 text-center">
              <p className="text-sm font-medium mb-1">Chào mừng {user.fullName}!</p>
              <p className="text-xs text-slate-400">
                Nhấn &ldquo;Bắt đầu phiên hỗ trợ mới&rdquo; ở cột bên trái để kết nối với nhân viên trực tuyến.
              </p>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-white">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900">
                      Phiên hỗ trợ #{activeSession.id}
                    </span>
                    {renderStatusBadge(activeSession)}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {activeSession.agentName ? (
                      <span className="inline-flex items-center gap-1.5">
                        Nhân viên: <strong>{activeSession.agentName}</strong>
                        <span
                          className={`inline-block w-2 h-2 rounded-full ${
                            activeSession.agentOnline ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        <span>{activeSession.agentOnline ? 'Online' : 'Offline'}</span>
                      </span>
                    ) : (
                      'Yêu cầu của bạn đang nằm trong hàng đợi...'
                    )}
                  </div>
                </div>

                {activeSession.status !== 'CLOSED' && (
                  <button
                    type="button"
                    onClick={handleCloseSession}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700"
                  >
                    Kết thúc phiên
                  </button>
                )}
              </div>

              <ChatMessageList
                messages={messagesBySession[activeSession.id] || []}
                currentUserId={user.id}
                typingUserName={typingBySession[activeSession.id]}
              />

              {activeSession.status === 'WAITING' && (
                <div className="px-3 py-2 bg-violet-50/70 border-t border-violet-100 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-violet-700">Gợi ý nhanh (Auto-Bot):</span>
                  {[
                    { label: '1. Giờ làm việc', text: '1' },
                    { label: '2. Báo lỗi kỹ thuật', text: '2' },
                    { label: '3. Gặp nhân viên trực tiếp', text: '3' }
                  ].map((q) => (
                    <button
                      key={q.text}
                      type="button"
                      onClick={() => sendMessage(activeSession.id, q.text)}
                      className="px-2.5 py-1 rounded-full bg-white hover:bg-violet-100 border border-violet-200 text-[11px] text-violet-800 transition"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleSend} className="p-3 border-t border-slate-200 bg-white flex gap-2">
                <input
                  type="text"
                  disabled={activeSession.status === 'CLOSED'}
                  value={inputText}
                  onChange={(e) => {
                    setInputText(e.target.value);
                    if (activeSession.status === 'ACTIVE') {
                      notifyTyping(activeSession.id);
                    }
                  }}
                  placeholder={
                    activeSession.status === 'CLOSED'
                      ? 'Phiên hỗ trợ đã kết thúc'
                      : simulatedOffline || wsStatus !== 'CONNECTED'
                      ? 'Đang mất kết nối — tin nhắn sẽ lưu vào Outbox và tự gửi khi kết nối lại...'
                      : 'Nhập tin nhắn cần hỗ trợ...'
                  }
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
                <button
                  type="submit"
                  disabled={activeSession.status === 'CLOSED' || !inputText.trim()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>Gửi</span>
                </button>
              </form>
            </>
          )}
        </main>

        {showLogs && <NetworkLogPanel logs={logs} />}
      </div>
    </div>
  );
}
