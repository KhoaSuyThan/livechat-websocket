import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, MessageSquare, CheckCircle2, X, Search, Star, Zap, FolderOpen, UploadCloud, ArrowRightLeft, Layers, Bot, Clock, Trash2, ArrowLeft } from 'lucide-react';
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
import ThemePickerButton from '../components/ThemePickerButton';
import ConfirmDialog from '../components/ConfirmDialog';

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
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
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
    refreshSessions,
    setActiveSessionId,
    notifyTyping,
    sendMessage,
    recallMessage,
    editMessage,
    toggleReaction,
    togglePin
  } = useLiveChat(user, token, onUserUpdated);

  // Ho tro nhan vien mo nhieu tab phien chat cung luc (desktop) va dieu huong 1 cot tren mobile
  const [openTabIds, setOpenTabIds] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [mobileView, setMobileView] = useState('list');
  const [acceptingId, setAcceptingId] = useState(null);
  const [transferring, setTransferring] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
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

  // Cap nhat thoi gian cho hang doi moi 30 giay
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const formatWaitDuration = (startIso) => {
    if (!startIso) return '';
    const diffSec = Math.max(0, Math.floor((nowTick - new Date(startIso).getTime()) / 1000));
    if (diffSec < 60) return 'Vừa vào';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `Chờ ${mins}p`;
    const hours = Math.floor(mins / 60);
    return `Chờ ${hours}g ${mins % 60}p`;
  };

  // Phan nhom & sap xep:
  // 1) Hang doi phong ban (WAITING): FIFO (cho lau nhat len dau)
  // 2) Moi phan cong (chua tra loi): cho lau nhat len dau
  // 3) Dang ho tro: tin nhan moi nhat / chua doc len dau (kieu Zalo/Messenger)
  // 4) Da dong: moi dong len dau
  const queuedSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === 'WAITING' && !s.agentId && (!user.department || s.department === user.department))
        .sort((a, b) => {
          const ta = new Date(a.queuedAt || a.createdAt).getTime();
          const tb = new Date(b.queuedAt || b.createdAt).getTime();
          return ta !== tb ? ta - tb : a.id - b.id;
        }),
    [sessions, user.department]
  );

  const pendingReplySessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === 'ACTIVE' && s.agentId === user.id && s.botActive)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [sessions, user.id]
  );

  const activeSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === 'ACTIVE' && s.agentId === user.id && !s.botActive)
        .sort((a, b) => {
          const ua = unreadCounts[a.id] > 0 ? 1 : 0;
          const ub = unreadCounts[b.id] > 0 ? 1 : 0;
          if (ua !== ub) return ub - ua;
          const ta = new Date(a.lastMessageAt || a.createdAt).getTime();
          const tb = new Date(b.lastMessageAt || b.createdAt).getTime();
          return tb - ta;
        }),
    [sessions, user.id, unreadCounts]
  );

  const closedSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === 'CLOSED' && s.agentId === user.id)
        .sort((a, b) => new Date(b.closedAt || b.createdAt).getTime() - new Date(a.closedAt || a.createdAt).getTime()),
    [sessions, user.id]
  );

  const currentLoadCount = pendingReplySessions.length + activeSessions.length;
  const maxConcurrentLoad = 5;

  const renderDeptBadge = (code) => {
    const info = getDepartmentInfo(code);
    if (!info) return null;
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

  const openSessionTab = useCallback((sessionId) => {
    if (!sessionId) return;
    setOpenTabIds((prev) => (prev.includes(sessionId) ? prev : [...prev, sessionId]));
    setSelectedId(sessionId);
    setMobileView('chat');
  }, []);

  const handleAcceptQueued = async (sessionId) => {
    if (!sessionId || acceptingId) return;
    setAcceptingId(sessionId);
    setErrorMsg('');
    try {
      const accepted = await sessionsApi.accept(sessionId);
      setSessions((prev) => {
        const exists = prev.some((s) => s.id === accepted.id);
        return exists ? prev.map((s) => (s.id === accepted.id ? accepted : s)) : [accepted, ...prev];
      });
      openSessionTab(accepted.id);
      showToast(`Đã tiếp nhận phiên #${accepted.id} từ hàng đợi`, 'success');
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message || 'Không thể tiếp nhận phiên chat', 'error');
    } finally {
      setAcceptingId(null);
    }
  };

  // Click vao thong bao tren nut Chuong -> danh dau da doc & mo thang doan chat tuong ung
  const handleSelectNotification = useCallback(
    async (notif) => {
      if (!notif) return;
      if (!notif.isRead) {
        markNotificationRead(notif.id);
      }
      if (notif.sessionId) {
        if (!sessions.some((s) => s.id === notif.sessionId)) {
          await refreshSessions();
        }
        openSessionTab(notif.sessionId);
      }
    },
    [markNotificationRead, openSessionTab, refreshSessions, sessions]
  );

  const closeTabOnly = (e, sessionId) => {
    e.stopPropagation();
    const remaining = openTabIds.filter((id) => id !== sessionId);
    setOpenTabIds(remaining);
    if (selectedId === sessionId) {
      setSelectedId(remaining.length > 0 ? remaining[0] : null);
    }
  };

  const handleTransferSession = async (sessionId, targetDept) => {
    if (!targetDept) return;
    setErrorMsg('');
    setTransferring(true);
    try {
      const updated = await sessionsApi.transfer(sessionId, targetDept);
      setSessions((prev) => prev.filter((s) => s.id !== updated.id));
      setOpenTabIds((prev) => prev.filter((id) => id !== sessionId));
      setSelectedId((prev) => (prev === sessionId ? null : prev));
      showToast(
        `Đã chuyển phiên #${updated.id} sang ${getDepartmentInfo(targetDept)?.shortLabel || targetDept} (${updated.agentName || 'nhân viên mới'})`,
        'info'
      );
    } catch (err) {
      setErrorMsg(err.message);
      showToast(err.message, 'error', 4000);
    } finally {
      setTransferring(false);
    }
  };

  const [confirmAction, setConfirmAction] = useState(null); // { type: 'close' | 'delete' | 'transfer', sessionId, targetDept? }
  const [confirmLoading, setConfirmLoading] = useState(false);

  const handleCloseSession = (sessionId) => {
    if (!sessionId) return;
    setConfirmAction({ type: 'close', sessionId });
  };

  const handleDeleteSession = (sessionId) => {
    if (!sessionId) return;
    setConfirmAction({ type: 'delete', sessionId });
  };

  const requestTransferSession = (sessionId, targetDept) => {
    if (!sessionId || !targetDept) return;
    setConfirmAction({ type: 'transfer', sessionId, targetDept });
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    setConfirmLoading(true);
    try {
      if (confirmAction.type === 'close') {
        const closed = await sessionsApi.close(confirmAction.sessionId);
        setSessions((prev) => prev.map((s) => (s.id === closed.id ? closed : s)));
        showToast(`Đã đóng phiên hỗ trợ #${closed.id}`, 'info');
      } else if (confirmAction.type === 'delete') {
        await sessionsApi.remove(confirmAction.sessionId);
        setSessions((prev) => prev.filter((s) => s.id !== confirmAction.sessionId));
        setOpenTabIds((prev) => prev.filter((id) => id !== confirmAction.sessionId));
        if (selectedId === confirmAction.sessionId) {
          setSelectedId(null);
        }
        showToast(`Đã xóa phiên hỗ trợ #${confirmAction.sessionId}`, 'info');
      } else if (confirmAction.type === 'transfer') {
        await handleTransferSession(confirmAction.sessionId, confirmAction.targetDept);
      }
      setConfirmAction(null);
    } catch (err) {
      showToast(
        err.message || (confirmAction.type === 'delete' ? 'Không thể xóa phiên chat' : 'Không thể đóng phiên chat'),
        'error'
      );
    } finally {
      setConfirmLoading(false);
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
    <div className="h-[100dvh] flex flex-col bg-slate-100 overflow-hidden">
      <ConnectionStatusBar
        user={user}
        wsStatus={wsStatus}
        wsMeta={wsMeta}
        simulatedOffline={simulatedOffline}
        onToggleSimulateOffline={toggleSimulateOffline}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        onOpenProfile={() => setShowProfile(true)}
        showLogs={showLogs}
        onToggleLogs={() => setShowLogs((v) => !v)}
        onOpenMonitor={() => setShowMonitor(true)}
        notifications={notifications}
        unreadNotificationCount={unreadNotificationCount}
        onSelectNotification={handleSelectNotification}
        onMarkAllNotificationsRead={markAllNotificationsRead}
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
        {/* Cot trai: Chi so tai (X/5) + Hang doi FIFO + Moi phan cong + Dang ho tro + Da dong */}
        <aside
          className={`${
            mobileView === 'list' ? 'flex w-full' : 'hidden'
          } md:flex md:w-80 bg-gradient-to-b from-indigo-100/80 via-sky-50/80 to-slate-200/70 border-r border-indigo-200/80 flex-col shrink-0 overflow-y-auto`}
        >
          {/* Chi so tai hien tai cua nhan vien */}
          <div className="px-3 py-2.5 border-b border-indigo-200/70 bg-white/70 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              Tải hiện tại
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                currentLoadCount >= maxConcurrentLoad
                  ? 'bg-rose-100 text-rose-700 border-rose-300'
                  : currentLoadCount >= 3
                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                  : 'bg-emerald-100 text-emerald-700 border-emerald-300'
              }`}
            >
              Đang phụ trách: {currentLoadCount}/{maxConcurrentLoad}
            </span>
          </div>

          {/* Nhom 0: Hang doi phong ban (FIFO) */}
          <div className="p-3 border-b border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-rose-700">
                <Clock className="w-3.5 h-3.5" /> Hàng đợi phòng ban ({queuedSessions.length})
              </span>
            </div>
            {queuedSessions.length === 0 ? (
              <div className="text-xs text-slate-400 py-1">
                Không có khách nào đang chờ trong hàng đợi.
              </div>
            ) : (
              <div className="space-y-2">
                {queuedSessions.map((s, idx) => (
                  <div
                    key={s.id}
                    className="p-2.5 rounded-xl border border-rose-200 bg-rose-50/70 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold shrink-0">
                          #{s.queuePosition || idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {s.customerName}
                        </span>
                      </div>
                      <span className="text-[10px] font-medium text-rose-700 shrink-0">
                        {formatWaitDuration(s.queuedAt || s.createdAt)}
                      </span>
                    </div>
                    {s.projectName && (
                      <div className="text-[10px] font-medium text-indigo-700 bg-white border border-indigo-100 rounded px-1.5 py-0.5 inline-block max-w-full truncate">
                        {s.projectName}
                      </div>
                    )}
                    {s.lastMessage && (
                      <p className="text-[11px] text-slate-600 line-clamp-2">{s.lastMessage}</p>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openSessionTab(s.id)}
                        className="text-[11px] text-slate-600 hover:text-indigo-700 underline"
                      >
                        Xem trước
                      </button>
                      <button
                        type="button"
                        disabled={acceptingId === s.id}
                        onClick={() => handleAcceptQueued(s.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold transition disabled:opacity-50"
                      >
                        {acceptingId === s.id ? 'Đang nhận...' : 'Tiếp nhận ngay'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Nhom 1: Phien moi duoc phan cong, Chatbot dang tiep tam */}
          <div className="p-3 border-b border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700">
                <BellRing className="w-3.5 h-3.5" /> Mới phân công ({pendingReplySessions.length})
              </span>
            </div>
            {pendingReplySessions.length === 0 ? (
              <div className="text-xs text-slate-400 py-2">
                Chưa có phiên mới nào đang chờ bạn vào trả lời.
              </div>
            ) : (
              <div className="space-y-2">
                {pendingReplySessions.map((s) => {
                  const unread = unreadCounts[s.id] || 0;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => openSessionTab(s.id)}
                      className={`w-full text-left p-2.5 rounded-xl border transition space-y-1.5 ${
                        selectedId === s.id
                          ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-300'
                          : 'border-amber-200 bg-amber-50/60 hover:bg-amber-50'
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
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {renderDeptBadge(s.department)}
                          {unread > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                              {unread}
                            </span>
                          )}
                        </div>
                      </div>
                      {s.projectName && (
                        <div className="text-[10px] font-medium text-indigo-700 bg-white border border-indigo-100 rounded px-1.5 py-0.5 inline-block max-w-full truncate">
                          {s.projectName}
                        </div>
                      )}
                      {s.lastMessage && (
                        <p className="text-[11px] text-slate-600 line-clamp-2">{s.lastMessage}</p>
                      )}
                      <div className="text-[10px] font-medium text-amber-800 flex items-center justify-between">
                        <span>Chatbot đang tiếp tạm</span>
                        <span className="text-indigo-700">Bấm để vào trả lời →</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Nhom 2: Phien dang ho tro truc tiep */}
          <div className="p-3 border-b border-slate-200">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700 mb-2">
              <MessageSquare className="w-3.5 h-3.5" /> Đang hỗ trợ ({activeSessions.length})
            </div>
            {activeSessions.length === 0 ? (
              <div className="text-xs text-slate-400 py-2">Chưa có phiên nào đang trao đổi trực tiếp.</div>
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
                      {s.projectName && (
                        <div className="text-[10px] font-medium text-indigo-700 mt-1 truncate">
                          Dự án: {s.projectName}
                        </div>
                      )}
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

        {/* Khu vuc chat nhieu tab song song (ho tro keo tha anh/tep, 1 cot tren mobile) */}
        <main
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`${
            mobileView === 'chat' ? 'flex' : 'hidden'
          } md:flex relative flex-1 flex-col min-w-0 bg-white`}
        >
          {isDragging && (
            <div className="absolute inset-0 z-40 bg-indigo-600/15 backdrop-blur-[1px] border-2 border-dashed border-indigo-500 flex flex-col items-center justify-center pointer-events-none">
              <div className="px-6 py-4 rounded-2xl bg-white shadow-xl flex flex-col items-center gap-2 text-indigo-700">
                <UploadCloud className="w-8 h-8" />
                <span className="text-sm font-semibold">Thả ảnh hoặc tệp vào đây để gửi</span>
              </div>
            </div>
          )}

          {/* Thanh tab phien chat (an tren mobile vi da co nut Quay lai danh sach phien) */}
          {openTabIds.length > 0 && (
            <div className="hidden md:flex items-center gap-1 px-2 pt-2 bg-slate-100 border-b border-slate-200 overflow-x-auto">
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
                Hãy bấm vào nút <strong>Thông báo</strong> trên góc phải hoặc chọn một phiên được phân công ở cột trái để bắt đầu trả lời khách hàng.
              </p>
            </div>
          ) : (
            <>
              <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 flex items-center justify-between gap-2 sm:gap-3 bg-white shadow-2xs z-10">
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    className="md:hidden p-1.5 -ml-1 rounded-lg hover:bg-slate-100 text-slate-600 transition shrink-0"
                    title="Quay lại danh sách phiên"
                    aria-label="Quay lại danh sách phiên"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <UserAvatar
                    name={activeSession.customerName}
                    avatarUrl={activeSession.customerAvatarUrl}
                    size="sm"
                    isOnline={activeSession.customerOnline}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900 truncate max-w-[150px] sm:max-w-none">
                        <span className="hidden sm:inline">Khách hàng: </span>
                        {activeSession.customerName}
                      </span>
                      {renderDeptBadge(activeSession.department)}
                      {activeSession.projectName && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border bg-slate-100 text-slate-700 border-slate-200">
                          <Layers className="w-3 h-3 text-indigo-600" />
                          {activeSession.projectName}
                        </span>
                      )}
                      <span className="text-xs text-slate-400">#{activeSession.id}</span>
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
                      {activeSession.status === 'WAITING'
                        ? `Đang chờ trong hàng đợi (#${activeSession.queuePosition || 1})`
                        : activeSession.customerOnline
                        ? 'Khách hàng đang Online'
                        : 'Khách hàng đang Offline / Tạm mất kết nối'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <ThemePickerButton
                    chatThemeId={chatThemeId}
                    onChangeTheme={setChatTheme}
                    wallpaperId={wallpaperId}
                    onChangeWallpaper={setWallpaper}
                  />

                  <button
                    type="button"
                    onClick={() => setShowQuickReplyModal(true)}
                    className="inline-flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-medium"
                    title="Quản lý câu trả lời mẫu (/)"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Mẫu câu</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowMediaDrawer((v) => !v)}
                    className={`inline-flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs transition ${
                      showMediaDrawer
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                    title="Kho Ảnh / Video / Tệp / Ghi âm / Link"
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

                  {activeSession.status === 'WAITING' && !activeSession.agentId && (
                    <button
                      type="button"
                      disabled={acceptingId === activeSession.id}
                      onClick={() => handleAcceptQueued(activeSession.id)}
                      className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] sm:text-xs font-semibold disabled:opacity-50"
                    >
                      {acceptingId === activeSession.id ? 'Đang nhận...' : 'Tiếp nhận'}
                    </button>
                  )}

                  {activeSession.status === 'ACTIVE' && (
                    <>
                      <div className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700">
                        <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" />
                        <select
                          aria-label="Chuyển bộ phận"
                          disabled={transferring}
                          defaultValue=""
                          onChange={(e) => {
                            const val = e.target.value;
                            e.target.value = '';
                            if (val) requestTransferSession(activeSession.id, val);
                          }}
                          className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
                        >
                          <option value="" disabled>
                            Chuyển bộ phận...
                          </option>
                          {DEPARTMENTS.filter((d) => {
                            const currentDept = activeSession.department || 'DEV';
                            // Phong PM va BA chi co 1 nhan vien co dinh -> khong cho chuyen cung bo phan
                            if (d.code === currentDept && (d.code === 'PM' || d.code === 'BA')) {
                              return false;
                            }
                            return true;
                          }).map((d) => {
                            const isSameDept = d.code === (activeSession.department || 'DEV');
                            return (
                              <option key={d.code} value={d.code}>
                                {isSameDept
                                  ? `Nhân viên khác cùng phòng ${d.shortLabel} (${d.label})`
                                  : `Chuyển sang ${d.shortLabel} (${d.label})`}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCloseSession(activeSession.id)}
                        className="px-2 sm:px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] sm:text-xs font-medium"
                      >
                        <span className="sm:hidden">Đóng</span>
                        <span className="hidden sm:inline">Đóng phiên chat</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteSession(activeSession.id)}
                    className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 transition"
                    title="Xóa vĩnh viễn phiên này"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {activeSession.status === 'ACTIVE' && (
                <div className="sm:hidden px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 text-xs text-slate-700">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <select
                    aria-label="Chuyển bộ phận"
                    disabled={transferring}
                    defaultValue=""
                    onChange={(e) => {
                      const val = e.target.value;
                      e.target.value = '';
                      if (val) requestTransferSession(activeSession.id, val);
                    }}
                    className="flex-1 bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
                  >
                    <option value="" disabled>
                      Chuyển sang bộ phận khác...
                    </option>
                    {DEPARTMENTS.filter((d) => {
                      const currentDept = activeSession.department || 'DEV';
                      if (d.code === currentDept && (d.code === 'PM' || d.code === 'BA')) {
                        return false;
                      }
                      return true;
                    }).map((d) => {
                      const isSameDept = d.code === (activeSession.department || 'DEV');
                      return (
                        <option key={d.code} value={d.code}>
                          {isSameDept
                            ? `Nhân viên khác cùng phòng ${d.shortLabel} (${d.label})`
                            : `Chuyển sang ${d.shortLabel} (${d.label})`}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {activeSession.status === 'ACTIVE' && activeSession.botActive && (
                <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                  <Bot className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Chatbot đang hỗ trợ tạm khách hàng. Hãy gửi tin nhắn đầu tiên để tiếp quản cuộc trò chuyện và dừng Chatbot.
                  </span>
                </div>
              )}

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
                onRecall={(msgId, scope) => recallMessage(activeSession.id, msgId, scope)}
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
                wallpaper={chatWallpaper}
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

        {showLogs && <NetworkLogPanel logs={logs} onClose={() => setShowLogs(false)} />}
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
      <ConfirmDialog
        open={Boolean(confirmAction)}
        variant={confirmAction?.type === 'delete' ? 'danger' : 'warning'}
        title={
          confirmAction?.type === 'delete'
            ? `Xóa vĩnh viễn phiên #${confirmAction.sessionId}?`
            : confirmAction?.type === 'transfer'
              ? `Chuyển phiên #${confirmAction.sessionId} sang ${getDepartmentInfo(confirmAction.targetDept)?.shortLabel || confirmAction.targetDept}?`
              : `Đóng phiên hỗ trợ #${confirmAction?.sessionId}?`
        }
        description={
          confirmAction?.type === 'delete'
            ? 'Toàn bộ tin nhắn, ảnh và tệp đính kèm trong phiên này sẽ bị xóa sạch khỏi hệ thống và không thể khôi phục.'
            : confirmAction?.type === 'transfer'
              ? `Phiên hỗ trợ sẽ được bàn giao sang bộ phận ${getDepartmentInfo(confirmAction.targetDept)?.label || confirmAction.targetDept} theo cơ chế Round-Robin và rời khỏi danh sách của bạn.`
              : 'Sau khi đóng phiên, hai bên sẽ không thể gửi thêm tin nhắn và khách hàng sẽ nhận được khung đánh giá chất lượng.'
        }
        confirmLabel={
          confirmAction?.type === 'delete'
            ? 'Xóa phiên'
            : confirmAction?.type === 'transfer'
              ? 'Xác nhận chuyển'
              : 'Đóng phiên'
        }
        loading={confirmLoading}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
