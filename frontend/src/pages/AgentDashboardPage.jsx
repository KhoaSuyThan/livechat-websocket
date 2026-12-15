import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Inbox, MessageSquare, CheckCircle2, X, Search, Star, Zap, FolderOpen, UploadCloud, ArrowRightLeft } from 'lucide-react';
import { quickRepliesApi, sessionsApi } from '../services/api';
import { useLiveChat } from '../hooks/useLiveChat';
import { DEPARTMENTS, getDepartmentInfo } from '../utils/departments';
import { useToast } from '../context/ToastContext';
import ConnectionStatusBar from '../components/ConnectionStatusBar';
import ChatMessageList from '../components/ChatMessageList';
import ChatComposer from '../components/ChatComposer';
import ChatSearchBar from '../components/ChatSearchBar';
import SessionMediaDrawer from '../components/SessionMediaDrawer';
import SessionRatingCard from '../components/SessionRatingCard';
import QuickReplyModal from '../components/QuickReplyModal';
import ImageLightbox from '../components/ImageLightbox';
import NetworkLogPanel from '../components/NetworkLogPanel';
import ServerMonitorModal from '../components/ServerMonitorModal';
import ProfileModal from '../components/ProfileModal';
import UserAvatar from '../components/UserAvatar';

export default function AgentDashboardPage({ user, token, onUserUpdated, onLogout }) {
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
    draftsBySession,
    setSessionDraft,
    soundEnabled,
    toggleSound,
    chatTheme,
    chatThemeId,
    setChatTheme,
    chatWallpaper,
    wallpaperId,
    setWallpaper,
    setActiveSessionId,
    notifyTyping,
    sendMessage,
    recallMessage,
    editMessage,
    toggleReaction,
    togglePin
  } = useLiveChat(user, token, onUserUpdated);

  // Ho tro nhan vien mo nhieu tab phien chat cung luc
  const [openTabIds, setOpenTabIds] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [deptFilter, setDeptFilter] = useState(() => user?.department || 'ALL');
  const [acceptingId, setAcceptingId] = useState(null);
  const [transferring, setTransferring] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const { showToast } = useToast();
  const [showLogs, setShowLogs] = useState(false);
  const [showMonitor, setShowMonitor] = useState(false);
  const [showMediaDrawer, setShowMediaDrawer] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  const [quickReplies, setQuickReplies] = useState([]);
  const [showQuickReplyModal, setShowQuickReplyModal] = useState(false);

  const [replyingTo, setReplyingTo] = useState(null);
  const [editingMsg, setEditingMsg] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [jumpToMsgId, setJumpToMsgId] = useState(null);

  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIdx, setSearchIdx] = useState(0);

  const [isDragging, setIsDragging] = useState(false);
  const [droppedBatch, setDroppedBatch] = useState(null);
  const dragCounterRef = useRef(0);

  const allWaitingSessions = sessions.filter((s) => s.status === 'WAITING');
  const waitingSessions =
    deptFilter === 'ALL'
      ? allWaitingSessions
      : allWaitingSessions.filter((s) => (s.department || 'DEV') === deptFilter);
  const activeSessions = sessions.filter((s) => s.status === 'ACTIVE' && s.agentId === user.id);
  const closedSessions = sessions.filter((s) => s.status === 'CLOSED' && s.agentId === user.id);

  const renderDeptBadge = (code) => {
    const info = getDepartmentInfo(code);
    return (
      <span
        className={`inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${info.badgeCls}`}
      >
        {info.shortLabel}
      </span>
    );
  };

  const loadQuickReplies = useCallback(async () => {
    try {
      const list = await quickRepliesApi.list();
      setQuickReplies(list);
    } catch {
      // Bo qua neu mat ket noi tam thoi
    }
  }, []);

  useEffect(() => {
    loadQuickReplies();
  }, [loadQuickReplies]);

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
    setReplyingTo(null);
    setEditingMsg(null);
    setShowSearch(false);
    setSearchQuery('');
    setSearchIdx(0);
    setJumpToMsgId(null);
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
      showToast(`Đã tiếp nhận phiên #${accepted.id} (${accepted.customerName})`, 'success');
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error', 4000);
    } finally {
      setAcceptingId(null);
    }
  };

  const handleTransferSession = async (sessionId, targetDept) => {
    if (!targetDept) return;
    setErrorMsg('');
    setTransferring(true);
    try {
      const updated = await sessionsApi.transfer(sessionId, targetDept);
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setOpenTabIds((prev) => prev.filter((id) => id !== sessionId));
      setSelectedId((prev) => (prev === sessionId ? null : prev));
      showToast(
        `Đã chuyển phiên #${updated.id} sang bộ phận ${getDepartmentInfo(targetDept).shortLabel}`,
        'info'
      );
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error', 4000);
    } finally {
      setTransferring(false);
    }
  };

  const handleCloseSession = async (sessionId) => {
    try {
      const closed = await sessionsApi.close(sessionId);
      setSessions((prev) => prev.map((s) => (s.id === closed.id ? closed : s)));
      showToast(`Đã đóng phiên hỗ trợ #${closed.id}`, 'info');
    } catch (err) {
      showToast(err.message || 'Không thể đóng phiên chat', 'error');
    }
  };

  const activeSession = sessions.find((s) => s.id === selectedId) || null;
  const activeMessages = useMemo(
    () => (activeSession ? messagesBySession[activeSession.id] || [] : []),
    [activeSession, messagesBySession]
  );

  const matchedMsgIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return activeMessages
      .filter((m) => m.id && !m.isRecalled && m.msgType !== 'SYSTEM' && m.content?.toLowerCase().includes(q))
      .map((m) => m.id);
  }, [activeMessages, searchQuery]);

  useEffect(() => {
    setSearchIdx(matchedMsgIds.length > 0 ? matchedMsgIds.length - 1 : 0);
  }, [matchedMsgIds.length, searchQuery]);

  const activeMatchMsgId = matchedMsgIds.length > 0 ? matchedMsgIds[searchIdx] : null;

  const handleSearchPrev = useCallback(() => {
    if (matchedMsgIds.length === 0) return;
    setSearchIdx((i) => (i - 1 + matchedMsgIds.length) % matchedMsgIds.length);
  }, [matchedMsgIds.length]);

  const handleSearchNext = useCallback(() => {
    if (matchedMsgIds.length === 0) return;
    setSearchIdx((i) => (i + 1) % matchedMsgIds.length);
  }, [matchedMsgIds.length]);

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!activeSession || activeSession.status !== 'ACTIVE') return;
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragging(false);
    if (!activeSession || activeSession.status !== 'ACTIVE') return;
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      setDroppedBatch({ id: Date.now(), files: Array.from(files) });
    }
  };

  return (
    <div className="h-screen flex flex-col bg-slate-100">
      <ConnectionStatusBar
        user={user}
        wsStatus={wsStatus}
        wsMeta={wsMeta}
        simulatedOffline={simulatedOffline}
        onToggleSimulateOffline={toggleSimulateOffline}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        chatThemeId={chatThemeId}
        onChangeTheme={setChatTheme}
        wallpaperId={wallpaperId}
        onChangeWallpaper={setWallpaper}
        onOpenProfile={() => setShowProfile(true)}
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
                <Inbox className="w-3.5 h-3.5" /> Hàng đợi chờ ({waitingSessions.length}/{allWaitingSessions.length})
              </span>
            </div>
            <div className="flex flex-wrap gap-1 mb-2.5">
              {[
                { code: 'ALL', label: 'Tất cả', count: allWaitingSessions.length },
                ...DEPARTMENTS.map((d) => ({
                  code: d.code,
                  label: d.shortLabel,
                  count: allWaitingSessions.filter((s) => (s.department || 'DEV') === d.code).length
                }))
              ].map((tab) => (
                <button
                  key={tab.code}
                  type="button"
                  onClick={() => setDeptFilter(tab.code)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition ${
                    deptFilter === tab.code
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>
            {waitingSessions.length === 0 ? (
              <div className="text-xs text-slate-400 py-2">
                {allWaitingSessions.length === 0
                  ? 'Không có khách hàng nào đang chờ.'
                  : 'Không có khách chờ thuộc bộ phận đang lọc.'}
              </div>
            ) : (
              <div className="space-y-2">
                {waitingSessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-2.5 rounded-xl border border-amber-200 bg-amber-50/60 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          name={s.customerName}
                          avatarUrl={s.customerAvatarUrl}
                          size="xs"
                          isOnline={s.customerOnline}
                        />
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {s.customerName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {renderDeptBadge(s.department)}
                        <span className="text-[11px] text-slate-500">#{s.id}</span>
                      </div>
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
                        <div className="flex items-center gap-2 min-w-0">
                          <UserAvatar
                            name={s.customerName}
                            avatarUrl={s.customerAvatarUrl}
                            size="xs"
                            isOnline={s.customerOnline}
                          />
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {s.customerName}
                          </span>
                          {renderDeptBadge(s.department)}
                        </div>
                        {unread > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                            {unread}
                          </span>
                        )}
                      </div>
                      {draftsBySession[s.id]?.trim() ? (
                        <div className="text-[11px] text-slate-600 truncate mt-0.5">
                          <span className="text-rose-600 font-semibold">[Nháp]</span>{' '}
                          {draftsBySession[s.id]}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          #{s.id} · {s.lastMessage || 'Bắt đầu trao đổi...'}
                        </div>
                      )}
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
                    selectedId === s.id
                      ? 'bg-slate-200 text-slate-900'
                      : 'hover:bg-slate-100 text-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-medium">
                    <span className="truncate">
                      #{s.id} · {s.customerName}
                    </span>
                    {s.rating && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] text-amber-600 shrink-0">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {s.rating}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{s.lastMessage}</div>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Khu vuc chat nhieu tab song song (ho tro keo tha anh/tep) */}
        <main
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="relative flex-1 flex flex-col min-w-0 bg-white"
        >
          {isDragging && (
            <div className="absolute inset-0 z-40 bg-indigo-600/15 backdrop-blur-[1px] border-2 border-dashed border-indigo-500 flex flex-col items-center justify-center pointer-events-none">
              <div className="px-6 py-4 rounded-2xl bg-white shadow-xl flex flex-col items-center gap-2 text-indigo-700">
                <UploadCloud className="w-8 h-8" />
                <span className="text-sm font-semibold">Thả ảnh hoặc tệp vào đây để gửi</span>
              </div>
            </div>
          )}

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
                    {!isSelected && draftsBySession[tabId]?.trim() && (
                      <span
                        className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-700 text-[10px] font-semibold"
                        title={`Bản nháp: ${draftsBySession[tabId]}`}
                      >
                        Nháp
                      </span>
                    )}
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
              <p className="text-sm font-medium text-slate-600 mb-1">
                Chưa chọn phiên chat nào
              </p>
              <p className="text-xs">
                Hãy bấm &ldquo;Tiếp nhận phiên này&rdquo; ở hàng đợi hoặc chọn một phiên đang phụ trách ở cột trái.
              </p>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <UserAvatar
                    name={activeSession.customerName}
                    avatarUrl={activeSession.customerAvatarUrl}
                    size="md"
                    isOnline={activeSession.customerOnline}
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900">
                        Khách hàng: {activeSession.customerName}
                      </span>
                      {renderDeptBadge(activeSession.department)}
                      <span className="text-xs text-slate-400">#{activeSession.id}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {activeSession.customerOnline
                        ? 'Khách hàng đang Online'
                        : 'Khách hàng đang Offline / Tạm mất kết nối'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickReplyModal(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-medium"
                    title="Quản lý câu trả lời mẫu (/)"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Mẫu câu</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowMediaDrawer((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs transition ${
                      showMediaDrawer
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                    title="Kho Ảnh / Tệp / Ghi âm / Link"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span className="hidden sm:inline">Kho lưu trữ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowSearch((v) => !v);
                      setSearchQuery('');
                    }}
                    className={`p-1.5 rounded-lg border text-xs transition ${
                      showSearch
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                    title="Tìm kiếm tin nhắn trong phiên"
                  >
                    <Search className="w-4 h-4" />
                  </button>

                  {activeSession.status === 'ACTIVE' && (
                    <>
                      <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700">
                        <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" />
                        <select
                          aria-label="Chuyển bộ phận"
                          disabled={transferring}
                          defaultValue=""
                          onChange={(e) => {
                            const val = e.target.value;
                            e.target.value = '';
                            if (val) handleTransferSession(activeSession.id, val);
                          }}
                          className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
                        >
                          <option value="" disabled>
                            Chuyển bộ phận...
                          </option>
                          {DEPARTMENTS.filter((d) => d.code !== (activeSession.department || 'DEV')).map((d) => (
                            <option key={d.code} value={d.code}>
                              Chuyển sang {d.shortLabel} ({d.label})
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCloseSession(activeSession.id)}
                        className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium"
                      >
                        Đóng phiên chat
                      </button>
                    </>
                  )}
                </div>
              </div>

              {showSearch && (
                <ChatSearchBar
                  query={searchQuery}
                  onChangeQuery={setSearchQuery}
                  matchCount={matchedMsgIds.length}
                  activeIndex={searchIdx}
                  onPrev={handleSearchPrev}
                  onNext={handleSearchNext}
                  onClose={() => {
                    setShowSearch(false);
                    setSearchQuery('');
                  }}
                />
              )}

              <ChatMessageList
                messages={activeMessages}
                currentUserId={user.id}
                typingUserName={typingBySession[activeSession.id]}
                theme={chatTheme}
                wallpaper={chatWallpaper}
                sessionClosed={activeSession.status !== 'ACTIVE'}
                searchQuery={showSearch ? searchQuery : ''}
                activeMatchMsgId={activeMatchMsgId}
                jumpToMsgId={jumpToMsgId}
                onClearJump={() => setJumpToMsgId(null)}
                onReply={(msg) => {
                  setEditingMsg(null);
                  setReplyingTo(msg);
                }}
                onEdit={(msg) => {
                  setReplyingTo(null);
                  setEditingMsg(msg);
                }}
                onRecall={(msgId) => recallMessage(activeSession.id, msgId)}
                onToggleReaction={(msgId, emoji) => toggleReaction(activeSession.id, msgId, emoji)}
                onTogglePin={(msgId, isPinned) => togglePin(activeSession.id, msgId, isPinned)}
                onPreviewImage={setPreviewImage}
              />

              {activeSession.status === 'CLOSED' && (
                <SessionRatingCard session={activeSession} isCustomer={false} />
              )}

              <ChatComposer
                session={activeSession}
                userRole={user.role}
                disabled={activeSession.status !== 'ACTIVE'}
                theme={chatTheme}
                placeholder={
                  activeSession.status === 'CLOSED'
                    ? 'Phiên hỗ trợ đã đóng'
                    : simulatedOffline || wsStatus !== 'CONNECTED'
                    ? 'Đang mất kết nối — tin nhắn sẽ vào Outbox và tự gửi khi kết nối lại...'
                    : `Trả lời ${activeSession.customerName} (gõ /, kéo thả/dán ảnh Ctrl+V, hoặc ghi âm)...`
                }
                quickReplies={quickReplies}
                replyingTo={replyingTo}
                editingMsg={editingMsg}
                draft={draftsBySession[activeSession.id] || ''}
                onDraftChange={setSessionDraft}
                droppedBatch={droppedBatch}
                onClearDroppedBatch={() => setDroppedBatch(null)}
                onCancelReply={() => setReplyingTo(null)}
                onCancelEdit={() => setEditingMsg(null)}
                onSaveEdit={editMessage}
                onSendMessage={sendMessage}
                onNotifyTyping={notifyTyping}
                onOpenQuickReplyModal={() => setShowQuickReplyModal(true)}
              />
            </>
          )}
        </main>

        {showMediaDrawer && activeSession && (
          <SessionMediaDrawer
            isOpen={showMediaDrawer}
            onClose={() => setShowMediaDrawer(false)}
            messages={activeMessages}
            onPreviewImage={setPreviewImage}
            onJumpToMessage={(msgId) => setJumpToMsgId(msgId)}
          />
        )}

        {showLogs && <NetworkLogPanel logs={logs} />}
      </div>

      <ServerMonitorModal isOpen={showMonitor} onClose={() => setShowMonitor(false)} />
      <QuickReplyModal
        isOpen={showQuickReplyModal}
        onClose={() => setShowQuickReplyModal(false)}
        quickReplies={quickReplies}
        onRefresh={loadQuickReplies}
      />
      <ImageLightbox image={previewImage} onClose={() => setPreviewImage(null)} />
      <ProfileModal
        isOpen={showProfile}
        onClose={() => setShowProfile(false)}
        user={user}
        onUserUpdated={onUserUpdated}
      />
    </div>
  );
}
