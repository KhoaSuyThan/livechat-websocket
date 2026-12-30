import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PlusCircle,
  CheckCircle2,
  Clock,
  XCircle,
  Search,
  FolderOpen,
  UploadCloud,
  Bug,
  Sparkles,
  Briefcase,
  ShieldCheck,
  Bot,
  Send,
  Layers,
  Trash2,
  X
} from 'lucide-react';
import { projectsApi, sessionsApi } from '../services/api';
import { useLiveChat } from '../hooks/useLiveChat';
import {
  COMPANY_FAQ_SUGGESTIONS,
  DEPARTMENTS,
  getDepartmentInfo
} from '../utils/departments';
import { useToast } from '../context/ToastContext';
import ConnectionStatusBar from '../components/ConnectionStatusBar';
import ChatMessageList from '../components/ChatMessageList';
import ChatComposer from '../components/ChatComposer';
import ChatSearchBar from '../components/ChatSearchBar';
import SessionMediaDrawer from '../components/SessionMediaDrawer';
import SessionRatingCard from '../components/SessionRatingCard';
import ImageLightbox from '../components/ImageLightbox';
import NetworkLogPanel from '../components/NetworkLogPanel';
import ProfileModal from '../components/ProfileModal';
import UserAvatar from '../components/UserAvatar';
import ThemePickerButton from '../components/ThemePickerButton';
import ConfirmDialog from '../components/ConfirmDialog';

export default function CustomerChatPage({ user, token, onUserUpdated, onLogout }) {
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

  // Mac dinh khi dang nhap: selectedId = null -> hien thi ngay Khung chat moi voi loi chao Chatbot
  const [selectedId, setSelectedId] = useState(null);
  const [myProjects, setMyProjects] = useState([]);
  const [pendingProject, setPendingProject] = useState('');
  const [newChatText, setNewChatText] = useState('');
  const [creating, setCreating] = useState(false);
  const [assigningDept, setAssigningDept] = useState(null);

  // Tai danh sach du an rieng cua chinh khach hang dang dang nhap (loc theo JWT userId)
  useEffect(() => {
    let active = true;
    projectsApi
      .mine()
      .then((list) => {
        if (active) setMyProjects(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (active) setMyProjects([]);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const projectOptions = useMemo(() => {
    const owned = myProjects.map((p) => p.name);
    return [...owned, 'Dự án mới / Tư vấn'];
  }, [myProjects]);

  const [showLogs, setShowLogs] = useState(false);
  const { showToast } = useToast();
  const [showMediaDrawer, setShowMediaDrawer] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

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

  useEffect(() => {
    setActiveSessionId(selectedId);
    setReplyingTo(null);
    setEditingMsg(null);
    setShowSearch(false);
    setSearchQuery('');
    setSearchIdx(0);
    setJumpToMsgId(null);
  }, [selectedId, setActiveSessionId]);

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

  // Tao phien chat moi khi khach tuong tac lan dau tren Khung chat moi (chon phong ban, bam FAQ hoac gui tin nhan)
  const startNewSession = async ({ initialMessage = null, department = null, projectName = null }) => {
    if (creating) return;
    setCreating(true);
    try {
      const created = await sessionsApi.create(
        initialMessage,
        department,
        projectName || pendingProject || null
      );
      setSessions((prev) => {
        if (prev.some((s) => s.id === created.id)) {
          return prev.map((s) => (s.id === created.id ? created : s));
        }
        return [created, ...prev];
      });
      setSelectedId(created.id);
      setMobileSidebarOpen(false);
      setNewChatText('');
      if (created.status === 'WAITING' && created.department) {
        showToast(
          `Bạn đang ở vị trí #${created.queuePosition || 1} trong hàng đợi phòng ${created.department}.`,
          'info',
          4500
        );
      } else if (created.department && created.agentName) {
        showToast(
          `Đã phân công ${created.agentName} (${created.department}) hỗ trợ phiên #${created.id}`,
          'success',
          4000
        );
      }
    } catch (err) {
      showToast(err.message || 'Không thể mở cuộc trò chuyện mới', 'error');
    } finally {
      setCreating(false);
    }
  };

  // Chon phong ban khi dang o trong phien chi chat voi Bot -> Round-Robin phan cong nhan vien
  const handleAssignDepartment = async (deptCode) => {
    if (!activeSession || assigningDept) return;
    setAssigningDept(deptCode);
    try {
      const updated = await sessionsApi.assign(
        activeSession.id,
        deptCode,
        activeSession.projectName || pendingProject || null
      );
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      if (updated.status === 'WAITING') {
        showToast(
          `Bạn đang ở vị trí #${updated.queuePosition || 1} trong hàng đợi phòng ${deptCode}. Trợ lý ảo vẫn hỗ trợ trong lúc chờ.`,
          'info',
          4500
        );
      } else {
        showToast(
          `Đã kết nối tới ${updated.agentName || 'nhân viên'} (${deptCode}). Chatbot vẫn hỗ trợ trong lúc chờ nhân viên trả lời.`,
          'success',
          4500
        );
      }
    } catch (err) {
      showToast(err.message || 'Không thể phân công phòng ban', 'error');
    } finally {
      setAssigningDept(null);
    }
  };

  const handleUpdateProject = async (projectName) => {
    if (!activeSession) {
      setPendingProject(projectName);
      return;
    }
    try {
      const updated = await sessionsApi.updateProject(activeSession.id, projectName);
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      showToast(`Đã gắn dự án: ${projectName}`, 'info', 2500);
    } catch (err) {
      showToast(err.message || 'Không thể cập nhật dự án', 'error');
    }
  };

  const handleNewChatFormSubmit = async (e) => {
    e.preventDefault();
    const text = newChatText.trim();
    if (!text) return;
    await startNewSession({ initialMessage: text, department: null, projectName: pendingProject || null });
  };

  const renderDeptIcon = (code, cls = 'w-4 h-4') => {
    if (code === 'BA') return <Sparkles className={cls} />;
    if (code === 'PM') return <Briefcase className={cls} />;
    if (code === 'QA') return <ShieldCheck className={cls} />;
    return <Bug className={cls} />;
  };

  const renderDeptBadge = (code) => {
    const info = getDepartmentInfo(code);
    if (!info) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-indigo-50 text-indigo-700 border-indigo-200">
          <Bot className="w-3 h-3" />
          Bot
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border ${info.badgeCls}`}
      >
        {renderDeptIcon(info.code, 'w-3 h-3')}
        {info.shortLabel}
      </span>
    );
  };

  const [confirmAction, setConfirmAction] = useState(null); // { type: 'close' | 'delete', sessionId }
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const handleCloseSession = (sessionId = activeSession?.id) => {
    if (!sessionId) return;
    setConfirmAction({ type: 'close', sessionId });
  };

  const handleDeleteSession = (sessionId) => {
    if (!sessionId) return;
    setConfirmAction({ type: 'delete', sessionId });
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    setConfirmLoading(true);
    try {
      if (confirmAction.type === 'close') {
        const closed = await sessionsApi.close(confirmAction.sessionId);
        setSessions((prev) => prev.map((s) => (s.id === closed.id ? closed : s)));
        showToast('Đã kết thúc phiên hỗ trợ', 'info');
      } else if (confirmAction.type === 'delete') {
        await sessionsApi.remove(confirmAction.sessionId);
        setSessions((prev) => prev.filter((s) => s.id !== confirmAction.sessionId));
        if (selectedId === confirmAction.sessionId) {
          setSelectedId(null);
        }
        showToast(`Đã xóa phiên #${confirmAction.sessionId}`, 'info');
      }
      setConfirmAction(null);
    } catch (err) {
      showToast(
        err.message || (confirmAction.type === 'delete' ? 'Không thể xóa phiên' : 'Không thể kết thúc phiên hỗ trợ'),
        'error'
      );
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!activeSession || activeSession.status === 'CLOSED') return;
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
    if (!activeSession || activeSession.status === 'CLOSED') return;
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      setDroppedBatch({ id: Date.now(), files: Array.from(files) });
    }
  };

  const renderStatusBadge = (s) => {
    if (s.status === 'CLOSED') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-slate-200 px-2 py-0.5 rounded-full">
          <XCircle className="w-3 h-3" /> Đã đóng
        </span>
      );
    }
    if (!s.agentId) {
      if (s.status === 'WAITING' && s.department) {
        return (
          <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full font-medium">
            <Clock className="w-3 h-3" /> Hàng đợi #{s.queuePosition || 1}
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
          <Bot className="w-3 h-3" /> Chat với Bot
        </span>
      );
    }
    if (s.botActive) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
          <Clock className="w-3 h-3" /> Chờ NV vào
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
        <CheckCircle2 className="w-3 h-3" /> Đang hỗ trợ
      </span>
    );
  };

  const activeDeptInfo = activeSession ? getDepartmentInfo(activeSession.department) : null;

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
        onOpenSidebar={() => setMobileSidebarOpen(true)}
        onLogout={onLogout}
      />

      <div className="relative flex-1 flex min-h-0">
        {/* Nen mo cho Drawer danh sach phien tren dien thoai */}
        {mobileSidebarOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-900/45 backdrop-blur-[1px] md:hidden"
            onClick={() => setMobileSidebarOpen(false)}
          />
        )}

        {/* Cot trai: Drawer tren mobile, cot co dinh 288px tren desktop */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-[85vw] max-w-xs md:static md:z-auto md:w-72 bg-gradient-to-b from-indigo-100/95 via-sky-50/95 to-slate-200/95 md:from-indigo-100/80 md:via-sky-50/80 md:to-slate-200/70 border-r border-indigo-200/80 flex flex-col shrink-0 shadow-xl md:shadow-none transition-transform duration-200 ${
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          }`}
        >
          <div className="p-3 border-b border-indigo-200/70 space-y-2 bg-indigo-100/60">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Cuộc trò chuyện của bạn
              </h2>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                className="md:hidden p-1 rounded-lg text-slate-500 hover:bg-indigo-200/60"
                aria-label="Đóng danh sách"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setPendingProject('');
                setMobileSidebarOpen(false);
              }}
              className={`w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
                selectedId === null
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs'
              }`}
            >
              <PlusCircle className="w-4 h-4" />
              Cuộc trò chuyện mới
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {sessions.length === 0 && (
              <div className="p-4 text-xs text-slate-500 text-center">
                Chưa có lịch sử phiên chat. Bạn có thể bắt đầu ngay ở khung chat bên phải.
              </div>
            )}
            {sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  setSelectedId(s.id);
                  setMobileSidebarOpen(false);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(s.id);
                    setMobileSidebarOpen(false);
                  }
                }}
                className={`group w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                  selectedId === s.id
                    ? 'bg-white border-indigo-500 ring-2 ring-indigo-500/15 shadow-sm'
                    : 'bg-white/95 hover:bg-white border-slate-200/90 hover:border-slate-300 shadow-2xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <UserAvatar
                      name={s.agentName || 'Trợ lý ảo'}
                      avatarUrl={s.agentAvatarUrl}
                      size="xs"
                      isOnline={s.agentName ? s.agentOnline : undefined}
                    />
                    <span className="text-xs font-semibold text-slate-800 truncate">Phiên #{s.id}</span>
                    {renderDeptBadge(s.department)}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {renderStatusBadge(s)}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSession(s.id);
                      }}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 opacity-70 group-hover:opacity-100 transition"
                      title="Xóa phiên này"
                      aria-label={`Xóa phiên #${s.id}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {s.projectName && (
                  <div className="text-[10px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-100 rounded px-1.5 py-0.5 inline-block mb-1 max-w-full truncate">
                    {s.projectName}
                  </div>
                )}
                <div className="text-xs text-slate-600 truncate">
                  {s.agentName ? `NV: ${s.agentName}` : 'Trợ lý ảo IT Outsource'}
                </div>
                {s.status !== 'CLOSED' && draftsBySession[s.id]?.trim() ? (
                  <div className="text-[11px] text-slate-600 truncate mt-1">
                    <span className="text-rose-600 font-semibold">[Nháp]</span>{' '}
                    {draftsBySession[s.id]}
                  </div>
                ) : (
                  s.lastMessage && (
                    <div className="text-[11px] text-slate-400 truncate mt-1">{s.lastMessage}</div>
                  )
                )}
              </div>
            ))}
          </div>
        </aside>

        {/* Khung chat chinh */}
        <main
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="relative flex flex-1 flex-col min-w-0 bg-white"
        >
          {isDragging && (
            <div className="absolute inset-0 z-40 bg-indigo-600/15 backdrop-blur-[1px] border-2 border-dashed border-indigo-500 flex flex-col items-center justify-center pointer-events-none">
              <div className="px-6 py-4 rounded-2xl bg-white shadow-xl flex flex-col items-center gap-2 text-indigo-700">
                <UploadCloud className="w-8 h-8" />
                <span className="text-sm font-semibold">Thả ảnh hoặc tệp vào đây để gửi</span>
              </div>
            </div>
          )}

          {!activeSession ? (
            /* Khung chat moi mo ngay khi dang nhap: Chatbot chao + chon Du an + chon Phong ban + FAQ */
            <>
              <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 flex items-center justify-between gap-2 sm:gap-3 bg-white shadow-2xs z-10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        Trợ lý ảo IT Outsource
                      </span>
                      <span className="hidden sm:inline text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium">
                        Sẵn sàng hỗ trợ
                      </span>
                      {pendingProject && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-medium truncate max-w-[160px]">
                          {pendingProject}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
                      Hỏi nhanh dịch vụ hoặc chọn phòng ban (PM · BA · Dev · QA)
                    </div>
                  </div>
                </div>
                <ThemePickerButton
                  chatThemeId={chatThemeId}
                  onChangeTheme={setChatTheme}
                  wallpaperId={wallpaperId}
                  onChangeWallpaper={setWallpaper}
                />
              </div>

              <div
                className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4"
                style={chatWallpaper?.style}
              >
                {/* The chao Chatbot chuyen nghiep (chon du an bang click, luoi 2x2 phong ban gon deu) */}
                <div className="flex items-start gap-2.5 max-w-xl">
                  <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="flex-1 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-2xl rounded-tl-sm shadow-sm overflow-hidden">
                    {/* Header loi chao */}
                    <div className="px-4 py-3 bg-gradient-to-r from-indigo-50/80 via-white to-white border-b border-slate-100">
                      <p className="text-sm font-semibold text-slate-900">
                        Xin chào {user.fullName}!
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Chọn dự án và phòng ban để kết nối nhân viên, hoặc hỏi nhanh Trợ lý ảo bên dưới.
                      </p>
                    </div>

                    <div className="p-4 space-y-3.5">
                      {/* 1. Chon du an dang nut bam (chi hien du an rieng cua khach hang) */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            <Layers className="w-3.5 h-3.5 text-indigo-600" />
                            Dự án liên quan
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {myProjects.length > 0 ? `${myProjects.length} dự án của bạn` : 'Tùy chọn'}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {projectOptions.map((proj) => {
                            const active = pendingProject === proj;
                            const ownedMeta = myProjects.find((p) => p.name === proj);
                            return (
                              <button
                                key={proj}
                                type="button"
                                onClick={() => setPendingProject(active ? '' : proj)}
                                title={ownedMeta ? `${ownedMeta.statusLabel} — ${ownedMeta.summary || ''}` : 'Tư vấn làm dự án mới'}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition ${
                                  active
                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                    : 'bg-slate-50/80 hover:bg-indigo-50/70 hover:border-indigo-300 text-slate-700 border-slate-200'
                                }`}
                              >
                                {active && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                                <span>{proj}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 2. Chon phong ban dang luoi 2x2 gon dep */}
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                          Kết nối phòng ban
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {DEPARTMENTS.map((dept) => (
                            <button
                              key={dept.code}
                              type="button"
                              disabled={creating}
                              title={dept.description}
                              onClick={() =>
                                startNewSession({
                                  department: dept.code,
                                  projectName: pendingProject || null
                                })
                              }
                              className="group flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 bg-white transition text-left disabled:opacity-50"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`inline-flex items-center justify-center w-6 h-6 rounded-lg border shrink-0 ${dept.badgeCls}`}
                                >
                                  {renderDeptIcon(dept.code, 'w-3.5 h-3.5')}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-800 leading-tight">
                                    {dept.shortLabel}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
                                    {dept.label}
                                  </div>
                                </div>
                              </div>
                              <span className="text-slate-300 group-hover:text-indigo-600 text-xs transition shrink-0">
                                →
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 3. Hoi nhanh FAQ cong ty */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-slate-100">
                        <span className="text-[11px] font-medium text-slate-400 mr-0.5">Hỏi nhanh:</span>
                        {[
                          { short: 'Dịch vụ', text: COMPANY_FAQ_SUGGESTIONS[0].text },
                          { short: 'Quy trình', text: COMPANY_FAQ_SUGGESTIONS[1].text },
                          { short: 'Báo giá', text: COMPANY_FAQ_SUGGESTIONS[2].text },
                          { short: 'Bảo hành', text: COMPANY_FAQ_SUGGESTIONS[3].text }
                        ].map((faq) => (
                          <button
                            key={faq.short}
                            type="button"
                            disabled={creating}
                            onClick={() =>
                              startNewSession({
                                initialMessage: faq.text,
                                department: null,
                                projectName: pendingProject || null
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-[11px] font-medium text-slate-600 transition disabled:opacity-50"
                          >
                            {faq.short}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* O nhap tin nhan san sang ngay khi dang nhap (doi mau theo anh nen + safe-area iOS) */}
              <form
                onSubmit={handleNewChatFormSubmit}
                className={`p-2.5 sm:p-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] border-t flex items-center gap-2 transition-colors ${chatWallpaper?.composerCls || 'bg-white border-slate-200'}`}
              >
                <input
                  type="text"
                  maxLength={2000}
                  value={newChatText}
                  disabled={creating}
                  onChange={(e) => setNewChatText(e.target.value)}
                  placeholder="Nhập câu hỏi cho Trợ lý ảo..."
                  className="flex-1 min-w-0 px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={creating || !newChatText.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition disabled:opacity-50 shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">{creating ? 'Đang gửi...' : 'Gửi'}</span>
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 flex items-center justify-between gap-2 sm:gap-3 bg-white shadow-2xs z-10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar
                    name={activeSession.agentName || 'Trợ lý ảo'}
                    avatarUrl={activeSession.agentAvatarUrl}
                    size="sm"
                    isOnline={activeSession.agentName ? activeSession.agentOnline : undefined}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        #{activeSession.id}
                      </span>
                      {renderDeptBadge(activeSession.department)}
                      {activeSession.projectName && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border bg-slate-100 text-slate-700 border-slate-200">
                          <Layers className="w-3 h-3 text-indigo-600" />
                          {activeSession.projectName}
                        </span>
                      )}
                      {renderStatusBadge(activeSession)}
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
                      {activeSession.agentName ? (
                        <span className="inline-flex items-center gap-1">
                          <strong>{activeSession.agentName}</strong>
                          <span>· {activeSession.agentOnline ? 'Online' : 'Offline'}</span>
                        </span>
                      ) : activeSession.status === 'WAITING' && activeSession.department ? (
                        `Hàng đợi phòng ${activeSession.department} · Vị trí #${activeSession.queuePosition || 1}`
                      ) : (
                        'Đang trò chuyện với Trợ lý ảo'
                      )}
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

                  {activeSession.status !== 'CLOSED' && (
                    <button
                      type="button"
                      onClick={() => handleCloseSession(activeSession.id)}
                      className="px-2 sm:px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-[11px] sm:text-xs font-medium text-slate-700"
                    >
                      <span className="sm:hidden">Đóng</span>
                      <span className="hidden sm:inline">Kết thúc phiên</span>
                    </button>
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

              {activeSession.status === 'WAITING' && activeSession.department && (
                <div className="px-3 sm:px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Bạn đang ở <strong>vị trí #{activeSession.queuePosition || 1}</strong> trong hàng đợi phòng{' '}
                    <strong>{activeSession.department}</strong>. Hệ thống sẽ tự động kết nối ngay khi có nhân viên sẵn sàng; trong lúc chờ bạn vẫn có thể nhắn thắc mắc hoặc gửi ảnh/video.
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
                sessionClosed={activeSession.status === 'CLOSED'}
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
                <SessionRatingCard
                  session={activeSession}
                  isCustomer
                  onRated={(updated) =>
                    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
                  }
                />
              )}

              {/* Thanh tuong tac khi chua chon phong ban: cho chon Du an + Ket noi phong ban */}
              {activeSession.status !== 'CLOSED' && !activeSession.department && (
                <div className="px-3 py-2 bg-indigo-50/80 border-t border-indigo-100 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-indigo-800">
                      Kết nối nhân viên phòng ban:
                    </span>
                    {DEPARTMENTS.map((dept) => (
                      <button
                        key={dept.code}
                        type="button"
                        disabled={Boolean(assigningDept)}
                        onClick={() => handleAssignDepartment(dept.code)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition bg-white hover:shadow-sm disabled:opacity-50 ${dept.badgeCls}`}
                      >
                        {renderDeptIcon(dept.code, 'w-3 h-3')}
                        {assigningDept === dept.code ? 'Đang kết nối...' : `${dept.shortLabel} · ${dept.label}`}
                      </button>
                    ))}
                  </div>
                  {!activeSession.projectName && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-600">Gắn dự án:</span>
                      {projectOptions.map((proj) => (
                        <button
                          key={proj}
                          type="button"
                          onClick={() => handleUpdateProject(proj)}
                          className="px-2 py-0.5 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-[10px] text-slate-700 transition"
                        >
                          {proj}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Thanh goi y Chatbot khi da phan cong phong ban nhung nhan vien chua nhan tin dau tien */}
              {activeSession.status !== 'CLOSED' && activeSession.department && activeSession.botActive && activeDeptInfo && (
                <div className="px-3 py-2 bg-violet-50/70 border-t border-violet-100 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-violet-700">
                    Chatbot đang hỗ trợ tạm ({activeDeptInfo.shortLabel}) · Gợi ý nhanh:
                  </span>
                  {activeDeptInfo.botSuggestions.map((q) => (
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

              <ChatComposer
                session={activeSession}
                userRole={user.role}
                disabled={activeSession.status === 'CLOSED'}
                theme={chatTheme}
                wallpaper={chatWallpaper}
                placeholder={
                  activeSession.status === 'CLOSED'
                    ? 'Phiên hỗ trợ đã kết thúc'
                    : simulatedOffline || wsStatus !== 'CONNECTED'
                    ? 'Đang mất kết nối — tin nhắn sẽ lưu vào Outbox và tự gửi khi kết nối lại...'
                    : 'Nhập tin nhắn, kéo thả/dán ảnh (Ctrl+V) hoặc ghi âm...'
                }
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
            : `Kết thúc phiên hỗ trợ #${confirmAction?.sessionId}?`
        }
        description={
          confirmAction?.type === 'delete'
            ? 'Toàn bộ tin nhắn, ảnh và tệp đính kèm trong phiên này sẽ bị xóa khỏi hệ thống và không thể khôi phục.'
            : 'Sau khi kết thúc, cả hai bên sẽ không thể gửi thêm tin nhắn trong phiên này. Bạn có thể đánh giá chất lượng hỗ trợ ngay sau đó.'
        }
        confirmLabel={confirmAction?.type === 'delete' ? 'Xóa phiên' : 'Kết thúc phiên'}
        loading={confirmLoading}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
