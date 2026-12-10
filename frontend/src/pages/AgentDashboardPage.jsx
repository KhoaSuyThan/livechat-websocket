import { useEffect, useState } from 'react';
import { Send, Inbox, MessageSquare, CheckCircle2, X } from 'lucide-react';
import { sessionsApi } from '../services/api';
import { useLiveChat } from '../hooks/useLiveChat';
import ConnectionStatusBar from '../components/ConnectionStatusBar';
import ChatMessageList from '../components/ChatMessageList';
import NetworkLogPanel from '../components/NetworkLogPanel';
import ServerMonitorModal from '../components/ServerMonitorModal';

export default function AgentDashboardPage({ user, token, onLogout }) {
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
    unreadCounts,
    setActiveSessionId,
    notifyTyping,
    sendMessage
  } = useLiveChat(user, token);

  // Ho tro nhan vien mo nhieu tab phien chat cung luc
  const [openTabIds, setOpenTabIds] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [inputText, setInputText] = useState('');
  const [acceptingId, setAcceptingId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [showLogs, setShowLogs] = useState(false);
  const [showMonitor, setShowMonitor] = useState(false);

  const waitingSessions = sessions.filter((s) => s.status === 'WAITING');
  const activeSessions = sessions.filter((s) => s.status === 'ACTIVE' && s.agentId === user.id);
  const closedSessions = sessions.filter((s) => s.status === 'CLOSED' && s.agentId === user.id);

  // Tu dong mo tab cho cac phien ACTIVE cua nhan vien khi moi dang nhap hoac reload
  useEffect(() => {
    if (activeSessions.length > 0 && openTabIds.length === 0) {
      const ids = activeSessions.map((s) => s.id);
      setOpenTabIds(ids);
      setSelectedId(ids[0]);
    }
  }, [activeSessions, openTabIds.length]);

  useEffect(() => {
    setActiveSessionId(selectedId);
  }, [selectedId, setActiveSessionId]);

  const openSessionTab = (sessionId) => {
    setOpenTabIds((prev) => (prev.includes(sessionId) ? prev : [...prev, sessionId]));
    setSelectedId(sessionId);
  };

  const closeTabOnly = (e, sessionId) => {
    e.stopPropagation();
    const remaining = openTabIds.filter((id) => id !== sessionId);
    setOpenTabIds(remaining);
    if (selectedId === sessionId) {
      setSelectedId(remaining.length > 0 ? remaining[0] : null);
    }
  };

  const handleAccept = async (sessionId) => {
    setErrorMsg('');
    setAcceptingId(sessionId);
    try {
      const accepted = await sessionsApi.accept(sessionId);
      setSessions((prev) => prev.map((s) => (s.id === accepted.id ? accepted : s)));
      openSessionTab(accepted.id);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setAcceptingId(null);
    }
  };

  const handleCloseSession = async (sessionId) => {
    const closed = await sessionsApi.close(sessionId);
    setSessions((prev) => prev.map((s) => (s.id === closed.id ? closed : s)));
  };

  const activeSession = sessions.find((s) => s.id === selectedId) || null;

  const handleSend = (e) => {
    e.preventDefault();
    if (!activeSession || activeSession.status !== 'ACTIVE' || !inputText.trim()) return;
    sendMessage(activeSession.id, inputText);
    setInputText('');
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
        onOpenMonitor={() => setShowMonitor(true)}
        onLogout={onLogout}
      />

      {errorMsg && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-2 text-xs text-rose-700 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="underline">
            Đóng
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {/* Cot trai: Hang doi khach cho + Danh sach phien cua nhan vien */}
        <aside className="w-80 bg-white border-r border-slate-200 flex flex-col shrink-0 overflow-y-auto">
          {/* Hang doi cho tiep nhan */}
          <div className="p-3 border-b border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700">
                <Inbox className="w-3.5 h-3.5" /> Hàng đợi chờ ({waitingSessions.length})
              </span>
            </div>
            {waitingSessions.length === 0 ? (
              <div className="text-xs text-slate-400 py-2">Không có khách hàng nào đang chờ.</div>
            ) : (
              <div className="space-y-2">
                {waitingSessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-2.5 rounded-xl border border-amber-200 bg-amber-50/60 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            s.customerOnline ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        <span className="text-xs font-semibold text-slate-900">{s.customerName}</span>
                      </div>
                      <span className="text-[11px] text-slate-500">#{s.id}</span>
                    </div>
                    {s.lastMessage && (
                      <p className="text-xs text-slate-600 line-clamp-2">{s.lastMessage}</p>
                    )}
                    <button
                      type="button"
                      disabled={acceptingId === s.id}
                      onClick={() => handleAccept(s.id)}
                      className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition disabled:opacity-50"
                    >
                      {acceptingId === s.id ? 'Đang tiếp nhận...' : 'Tiếp nhận phiên này'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Phien dang phu trach */}
          <div className="p-3 border-b border-slate-200">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700 mb-2">
              <MessageSquare className="w-3.5 h-3.5" /> Đang phụ trách ({activeSessions.length})
            </div>
            {activeSessions.length === 0 ? (
              <div className="text-xs text-slate-400 py-2">Chưa tiếp nhận phiên nào.</div>
            ) : (
              <div className="space-y-1.5">
                {activeSessions.map((s) => {
                  const unread = unreadCounts[s.id] || 0;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => openSessionTab(s.id)}
                      className={`w-full text-left p-2.5 rounded-xl border transition ${
                        selectedId === s.id
                          ? 'bg-indigo-50 border-indigo-300'
                          : 'bg-white hover:bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              s.customerOnline ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {s.customerName}
                          </span>
                        </div>
                        {unread > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                            {unread}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        #{s.id} · {s.lastMessage || 'Bắt đầu trao đổi...'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Lich su phien da dong */}
          <div className="p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              <CheckCircle2 className="w-3.5 h-3.5" /> Đã đóng ({closedSessions.length})
            </div>
            <div className="space-y-1">
              {closedSessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => openSessionTab(s.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition ${
                    selectedId === s.id ? 'bg-slate-200 text-slate-900' : 'hover:bg-slate-100 text-slate-600'
                  }`}
                >
                  <div className="font-medium truncate">
                    #{s.id} · {s.customerName}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{s.lastMessage}</div>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Khu vuc chat nhieu tab song song */}
        <main className="flex-1 flex flex-col min-w-0 bg-white">
          {/* Thanh tab phien chat */}
          {openTabIds.length > 0 && (
            <div className="flex items-center gap-1 px-2 pt-2 bg-slate-100 border-b border-slate-200 overflow-x-auto">
              {openTabIds.map((tabId) => {
                const s = sessions.find((x) => x.id === tabId);
                if (!s) return null;
                const unread = unreadCounts[tabId] || 0;
                const isSelected = selectedId === tabId;

                return (
                  <div
                    key={tabId}
                    onClick={() => setSelectedId(tabId)}
                    className={`group flex items-center gap-2 px-3 py-2 rounded-t-lg text-xs font-medium cursor-pointer border-t border-x shrink-0 ${
                      isSelected
                        ? 'bg-white text-indigo-700 border-slate-200 -mb-px pb-2.5'
                        : 'bg-slate-200/70 text-slate-600 border-transparent hover:bg-slate-200'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        s.customerOnline ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                    <span>
                      #{s.id} {s.customerName}
                    </span>
                    {unread > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px]">
                        {unread}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => closeTabOnly(e, tabId)}
                      className="text-slate-400 hover:text-slate-700"
                      title="Đóng tab"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {!activeSession ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-6 text-center">
              <p className="text-sm font-medium text-slate-600 mb-1">Chưa chọn phiên chat nào</p>
              <p className="text-xs">
                Hãy bấm &ldquo;Tiếp nhận phiên này&rdquo; ở hàng đợi hoặc chọn một phiên đang phụ trách ở cột trái.
              </p>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900">
                      Khách hàng: {activeSession.customerName}
                    </span>
                    <span className="text-xs text-slate-400">#{activeSession.id}</span>
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${
                        activeSession.customerOnline ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                    <span>
                      {activeSession.customerOnline
                        ? 'Khách hàng đang Online'
                        : 'Khách hàng đang Offline / Tạm mất kết nối'}
                    </span>
                  </div>
                </div>

                {activeSession.status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() => handleCloseSession(activeSession.id)}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium"
                  >
                    Đóng phiên chat
                  </button>
                )}
              </div>

              <ChatMessageList
                messages={messagesBySession[activeSession.id] || []}
                currentUserId={user.id}
                typingUserName={typingBySession[activeSession.id]}
              />

              <form onSubmit={handleSend} className="p-3 border-t border-slate-200 bg-white flex gap-2">
                <input
                  type="text"
                  disabled={activeSession.status !== 'ACTIVE'}
                  value={inputText}
                  onChange={(e) => {
                    setInputText(e.target.value);
                    if (activeSession.status === 'ACTIVE') {
                      notifyTyping(activeSession.id);
                    }
                  }}
                  placeholder={
                    activeSession.status === 'CLOSED'
                      ? 'Phiên hỗ trợ đã đóng'
                      : simulatedOffline || wsStatus !== 'CONNECTED'
                      ? 'Đang mất kết nối — tin nhắn sẽ vào Outbox và tự gửi khi kết nối lại...'
                      : `Trả lời ${activeSession.customerName}...`
                  }
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
                <button
                  type="submit"
                  disabled={activeSession.status !== 'ACTIVE' || !inputText.trim()}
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

      <ServerMonitorModal isOpen={showMonitor} onClose={() => setShowMonitor(false)} />
    </div>
  );
}
