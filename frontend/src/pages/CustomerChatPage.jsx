import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PlusCircle, CheckCircle2, Clock, XCircle, Search, FolderOpen, UploadCloud, Bug, Sparkles, Briefcase } from 'lucide-react';
import { sessionsApi } from '../services/api';
import { useLiveChat } from '../hooks/useLiveChat';
import { DEPARTMENTS, getDepartmentInfo } from '../utils/departments';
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

  const [selectedId, setSelectedId] = useState(null);
  const [selectedDepartment, setSelectedDepartment] = useState('DEV');
  const [initialQuestion, setInitialQuestion] = useState('');
  const [creating, setCreating] = useState(false);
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
    setReplyingTo(null);
    setEditingMsg(null);
    setShowSearch(false);
    setSearchQuery('');
    setSearchIdx(0);
    setJumpToMsgId(null);
  }, [selectedId, setActiveSessionId]);

  const activeSession = sessions.find((s) => s.id === selectedId) || null;
  const hasOpenSession = sessions.some((s) => s.status !== 'CLOSED');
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

  const handleCreateSession = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await sessionsApi.create(initialQuestion.trim() || null, selectedDepartment);
      setSessions((prev) => {
        if (prev.some((s) => s.id === created.id)) return prev;
        return [created, ...prev];
      });
      setSelectedId(created.id);
      setInitialQuestion('');
      showToast(
        `Đã mở phiên #${created.id} gửi tới bộ phận ${getDepartmentInfo(created.department).shortLabel}`,
        'success'
      );
    } catch (err) {
      showToast(err.message || 'Không thể tạo phiên hỗ trợ', 'error');
    } finally {
      setCreating(false);
    }
  };

  const renderDeptIcon = (code, cls = 'w-4 h-4') => {
    if (code === 'BA') return <Sparkles className={cls} />;
    if (code === 'PM') return <Briefcase className={cls} />;
    return <Bug className={cls} />;
  };

  const renderDeptBadge = (code) => {
    const info = getDepartmentInfo(code);
    return (
      <span
        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border ${info.badgeCls}`}
      >
        {renderDeptIcon(info.code, 'w-3 h-3')}
        {info.shortLabel}
      </span>
    );
  };

  const handleCloseSession = async () => {
    if (!activeSession || activeSession.status === 'CLOSED') return;
    try {
      const closed = await sessionsApi.close(activeSession.id);
      setSessions((prev) => prev.map((s) => (s.id === closed.id ? closed : s)));
      showToast('Đã kết thúc phiên hỗ trợ', 'info');
    } catch (err) {
      showToast(err.message || 'Không thể kết thúc phiên hỗ trợ', 'error');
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
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        chatThemeId={chatThemeId}
        onChangeTheme={setChatTheme}
        wallpaperId={wallpaperId}
        onChangeWallpaper={setWallpaper}
        onOpenProfile={() => setShowProfile(true)}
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
                <div>
                  <div className="text-[11px] font-medium text-slate-600 mb-1.5">
                    Chọn bộ phận cần liên hệ:
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {DEPARTMENTS.map((dept) => {
                      const active = selectedDepartment === dept.code;
                      return (
                        <button
                          key={dept.code}
                          type="button"
                          onClick={() => setSelectedDepartment(dept.code)}
                          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg border text-[11px] font-medium transition ${
                            active
                              ? dept.activeCardCls + ' text-slate-900'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                          title={dept.description}
                        >
                          {renderDeptIcon(dept.code, 'w-3.5 h-3.5')}
                          <span>{dept.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1 leading-snug">
                    <strong>{getDepartmentInfo(selectedDepartment).title}:</strong>{' '}
                    {getDepartmentInfo(selectedDepartment).description}
                  </p>
                </div>
                <input
                  type="text"
                  value={initialQuestion}
                  onChange={(e) => setInitialQuestion(e.target.value)}
                  placeholder="Mô tả ngắn vấn đề (tùy chọn)..."
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                >
                  <PlusCircle className="w-4 h-4" />
                  {creating
                    ? 'Đang tạo phiên...'
                    : `Liên hệ bộ phận ${getDepartmentInfo(selectedDepartment).shortLabel}`}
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
                  selectedId === s.id
                    ? 'bg-indigo-50/70 border-l-4 border-indigo-600'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <UserAvatar
                      name={s.agentName || 'Hỗ trợ viên'}
                      avatarUrl={s.agentAvatarUrl}
                      size="xs"
                      isOnline={s.agentName ? s.agentOnline : undefined}
                    />
                    <span className="text-xs font-semibold text-slate-800 truncate">Phiên #{s.id}</span>
                    {renderDeptBadge(s.department)}
                  </div>
                  {renderStatusBadge(s)}
                </div>
                <div className="text-xs text-slate-600 truncate">
                  {s.agentName ? `NV: ${s.agentName}` : 'Chưa có nhân viên tiếp nhận'}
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
              </button>
            ))}
          </div>
        </aside>

        {/* Khung chat chinh (ho tro keo tha anh/tep) */}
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

          {!activeSession ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 overflow-y-auto bg-slate-50/60">
              <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                <h2 className="text-base font-bold text-slate-900 mb-1">
                  Xin chào {user.fullName}, bạn cần hỗ trợ vấn đề gì về App?
                </h2>
                <p className="text-xs text-slate-500 mb-4">
                  Chọn đúng bộ phận chuyên môn để hệ thống kết nối bạn với nhân viên phù hợp nhất.
                </p>

                <form onSubmit={handleCreateSession} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {DEPARTMENTS.map((dept) => {
                      const active = selectedDepartment === dept.code;
                      return (
                        <button
                          key={dept.code}
                          type="button"
                          onClick={() => setSelectedDepartment(dept.code)}
                          className={`text-left p-3 rounded-xl border transition ${
                            active
                              ? dept.activeCardCls
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded border ${dept.badgeCls}`}
                            >
                              {renderDeptIcon(dept.code, 'w-3.5 h-3.5')}
                              {dept.shortLabel}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-slate-900 mb-0.5">
                            {dept.title}
                          </div>
                          <div className="text-[11px] text-slate-500 leading-snug">
                            {dept.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mô tả ngắn nội dung cần hỗ trợ (tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={initialQuestion}
                      onChange={(e) => setInitialQuestion(e.target.value)}
                      placeholder="Ví dụ: App bị văng khi mở màn hình thanh toán..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={creating}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition disabled:opacity-50"
                  >
                    <PlusCircle className="w-4 h-4" />
                    {creating
                      ? 'Đang mở hộp thoại hỗ trợ...'
                      : `Bắt đầu chat với bộ phận ${getDepartmentInfo(selectedDepartment).shortLabel} (${getDepartmentInfo(selectedDepartment).label})`}
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-white">
                <div className="flex items-center gap-2.5">
                  <UserAvatar
                    name={activeSession.agentName || 'Hỗ trợ viên'}
                    avatarUrl={activeSession.agentAvatarUrl}
                    size="md"
                    isOnline={activeSession.agentName ? activeSession.agentOnline : undefined}
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900">
                        Phiên hỗ trợ #{activeSession.id}
                      </span>
                      {renderDeptBadge(activeSession.department)}
                      {renderStatusBadge(activeSession)}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {activeSession.agentName ? (
                        <span className="inline-flex items-center gap-1.5">
                          Nhân viên: <strong>{activeSession.agentName}</strong>
                          <span>· {activeSession.agentOnline ? 'Đang hoạt động' : 'Ngoại tuyến'}</span>
                        </span>
                      ) : (
                        'Yêu cầu của bạn đang nằm trong hàng đợi...'
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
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
                onRecall={(msgId) => recallMessage(activeSession.id, msgId)}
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

              {activeSession.status === 'WAITING' && (
                <div className="px-3 py-2 bg-violet-50/70 border-t border-violet-100 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-violet-700">
                    Gợi ý nhanh ({getDepartmentInfo(activeSession.department).shortLabel} · Auto-Bot):
                  </span>
                  {getDepartmentInfo(activeSession.department).botSuggestions.map((q) => (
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

        {showLogs && <NetworkLogPanel logs={logs} />}
      </div>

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
