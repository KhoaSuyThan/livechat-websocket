import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Check,
  CheckCheck,
  Bot,
  Reply,
  Pencil,
  RotateCcw,
  SmilePlus,
  FileText,
  Download,
  ArrowDown,
  Pin,
  PinOff,
  Copy,
  ChevronDown,
  ChevronUp,
  Trash2,
  X
} from 'lucide-react';
import { attachmentsApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import VoiceMessagePlayer from './VoiceMessagePlayer';
import UserAvatar from './UserAvatar';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '😡'];
const LINK_SPLIT_REGEX = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;
const LINK_TEST_REGEX = /^(https?:\/\/|www\.)/i;

function formatDateLabel(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) return 'Hôm nay';
  if (diffDays === 1) return 'Hôm qua';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getDateKey(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatFileSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function canEditMessage(msg, currentUserId, sessionClosed) {
  if (sessionClosed || !msg.id || msg.isRecalled || msg.msgType !== 'TEXT') return false;
  if (msg.senderId !== currentUserId) return false;
  const ageMinutes = (Date.now() - new Date(msg.createdAt).getTime()) / 60000;
  return ageMinutes <= 15;
}

function highlightSegment(text, query, keyPrefix) {
  if (!query || !query.trim() || !text) return text;
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    regex.test(part) ? (
      <mark key={`${keyPrefix}-${idx}`} className="bg-amber-300 text-slate-900 rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

/**
 * Tu dong nhan dien URL thanh link bam mo tab moi ket hop highlight tu khoa tim kiem
 */
function renderLinkedText(text, query, isMine) {
  if (!text) return null;
  const tokens = text.split(LINK_SPLIT_REGEX);
  return tokens.map((token, idx) => {
    if (LINK_TEST_REGEX.test(token)) {
      const href = token.startsWith('http') ? token : `https://${token}`;
      return (
        <a
          key={`lnk-${idx}`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline break-all ${
            isMine ? 'text-cyan-100 hover:text-white' : 'text-indigo-600 hover:text-indigo-800'
          }`}
        >
          {highlightSegment(token, query, `lh-${idx}`)}
        </a>
      );
    }
    return <span key={`txt-${idx}`}>{highlightSegment(token, query, `th-${idx}`)}</span>;
  });
}

/**
 * Danh sach tin nhan trong 1 phien chat:
 * - Thanh Ghim co dinh (Pinned Bar), Phan cach ngay, Tim kiem, Nut cuon xuong
 * - Ho tro Anh (.png/.jpg/.jfif/...), Tep dinh kem, Tin nhan thoai (Voice), Reply trich dan
 * - Auto-Linkify, Copy nhanh, Ghim tin, Thu hoi (Recall), Chinh sua (Edit), Reaction
 */
export default function ChatMessageList({
  messages,
  currentUserId,
  typingUserName,
  theme,
  wallpaper,
  sessionClosed = false,
  searchQuery = '',
  activeMatchMsgId = null,
  jumpToMsgId = null,
  onClearJump,
  onReply,
  onEdit,
  onRecall,
  onToggleReaction,
  onTogglePin,
  onPreviewImage
}) {
  const containerRef = useRef(null);
  const bottomRef = useRef(null);
  const msgRefs = useRef({});

  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [openReactionForId, setOpenReactionForId] = useState(null);
  const [activeActionMsgId, setActiveActionMsgId] = useState(null);
  const [recallModalMsg, setRecallModalMsg] = useState(null);
  const [flashMsgId, setFlashMsgId] = useState(null);
  const [copiedMsgId, setCopiedMsgId] = useState(null);
  const [showAllPins, setShowAllPins] = useState(false);
  const { showToast } = useToast();

  const bubbleMineCls = theme?.bubbleMine || 'bg-indigo-600 text-white';

  const pinnedMessages = useMemo(
    () => (messages || []).filter((m) => m.id && m.isPinned && !m.isRecalled),
    [messages]
  );

  useEffect(() => {
    if (!showScrollBottom) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, typingUserName, showScrollBottom]);

  useEffect(() => {
    const targetId = activeMatchMsgId || jumpToMsgId;
    if (targetId && msgRefs.current[targetId]) {
      msgRefs.current[targetId].scrollIntoView({ behavior: 'smooth', block: 'center' });
      setFlashMsgId(targetId);
      const t = setTimeout(() => {
        setFlashMsgId(null);
        if (jumpToMsgId) onClearJump?.();
      }, 1500);
      return () => clearTimeout(t);
    }
  }, [activeMatchMsgId, jumpToMsgId, onClearJump]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceToBottom > 140);
  };

  const scrollToMessage = (targetId) => {
    const el = msgRefs.current[targetId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlashMsgId(targetId);
    setTimeout(() => setFlashMsgId((cur) => (cur === targetId ? null : cur)), 1500);
  };

  const handleCopy = async (msg) => {
    if (!msg?.content) return;
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMsgId(msg.id);
      showToast('Đã sao chép nội dung tin nhắn', 'success', 2200);
      setTimeout(() => setCopiedMsgId((cur) => (cur === msg.id ? null : cur)), 1400);
    } catch {
      showToast('Không thể sao chép trên trình duyệt này', 'error');
    }
  };

  const handleBubbleDoubleClick = (e, msg, canAct) => {
    if (!canAct || !msg?.id) return;
    if (e.target.closest('a, button, audio, input')) return;
    onToggleReaction?.(msg.id, '❤️');
  };

  const groupReactions = useMemo(() => {
    return (reactions = []) => {
      const map = new Map();
      for (const r of reactions) {
        if (!map.has(r.emoji)) {
          map.set(r.emoji, { emoji: r.emoji, count: 0, users: [], mine: false });
        }
        const entry = map.get(r.emoji);
        entry.count += 1;
        entry.users.push(r.userName);
        if (r.userId === currentUserId) entry.mine = true;
      }
      return Array.from(map.values());
    };
  }, [currentUserId]);

  const renderDeliveryStatus = (msg, onLightBg = false) => {
    if (msg.status === 'PENDING' || !msg.id) {
      return (
        <span className="inline-flex items-center gap-0.5 font-medium">
          <Clock className="w-3 h-3" /> Chờ gửi (Outbox)
        </span>
      );
    }
    if (msg.status === 'READ') {
      return (
        <span
          className={`inline-flex items-center gap-0.5 font-semibold ${
            onLightBg ? 'text-indigo-600' : 'text-cyan-200'
          }`}
          title={`#${msg.id} - Đã xem`}
        >
          <CheckCheck className="w-3.5 h-3.5" /> Đã xem
        </span>
      );
    }
    if (msg.status === 'DELIVERED') {
      return (
        <span className="inline-flex items-center gap-0.5" title={`#${msg.id} - Đã nhận`}>
          <CheckCheck className="w-3.5 h-3.5" /> Đã nhận
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5" title={`#${msg.id} - Đã gửi`}>
        <Check className="w-3 h-3" /> Đã gửi
      </span>
    );
  };

  if ((!messages || messages.length === 0) && !typingUserName) {
    return (
      <div
        className="flex-1 flex items-center justify-center text-slate-500 text-sm p-6 bg-slate-50"
        style={wallpaper?.style}
      >
        Chưa có tin nhắn nào trong phiên này.
      </div>
    );
  }

  let lastDateKey = '';
  const latestPin = pinnedMessages.length > 0 ? pinnedMessages[pinnedMessages.length - 1] : null;

  return (
    <div
      className="relative flex-1 min-h-0 flex flex-col bg-slate-50"
      style={wallpaper?.style}
    >
      {/* Thanh tin nhan da ghim o dau khung chat */}
      {latestPin && (
        <div className="border-b border-amber-200 bg-amber-50/90 px-3 py-2 text-xs z-10">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => scrollToMessage(latestPin.id)}
              className="flex items-center gap-2 min-w-0 flex-1 text-left hover:opacity-80"
            >
              <Pin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <div className="min-w-0 truncate text-slate-700">
                <span className="font-semibold text-amber-800">
                  Tin ghim ({latestPin.senderName}):{' '}
                </span>
                <span>
                  {latestPin.msgType === 'IMAGE'
                    ? '[Hình ảnh]'
                    : latestPin.msgType === 'VIDEO'
                    ? '[Video]'
                    : latestPin.msgType === 'VOICE'
                    ? '[Tin nhắn thoại]'
                    : latestPin.msgType === 'FILE'
                    ? `[Tệp] ${latestPin.content}`
                    : latestPin.content}
                </span>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {pinnedMessages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowAllPins((v) => !v)}
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-200/70 text-amber-900 text-[11px] font-medium"
                >
                  <span>+{pinnedMessages.length - 1}</span>
                  {showAllPins ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
              {!sessionClosed && (
                <button
                  type="button"
                  onClick={() => onTogglePin?.(latestPin.id, false)}
                  className="p-1 rounded hover:bg-amber-200/60 text-amber-700"
                  title="Bỏ ghim tin này"
                >
                  <PinOff className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {showAllPins && pinnedMessages.length > 1 && (
            <div className="mt-2 pt-2 border-t border-amber-200/80 space-y-1 max-h-32 overflow-y-auto">
              {pinnedMessages
                .slice()
                .reverse()
                .map((pm) => (
                  <div key={pm.id} className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        scrollToMessage(pm.id);
                        setShowAllPins(false);
                      }}
                      className="text-left truncate flex-1 text-[11px] text-slate-700 hover:underline"
                    >
                      <strong>{pm.senderName}:</strong>{' '}
                      {pm.msgType === 'VOICE' ? '[Tin nhắn thoại]' : pm.content}
                    </button>
                    {!sessionClosed && (
                      <button
                        type="button"
                        onClick={() => onTogglePin?.(pm.id, false)}
                        className="text-[11px] text-rose-600 hover:underline shrink-0"
                      >
                        Bỏ ghim
                      </button>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        onScroll={handleScroll}
        onClick={() => {
          if (openReactionForId) setOpenReactionForId(null);
          if (activeActionMsgId) setActiveActionMsgId(null);
        }}
        className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3"
      >
        {messages.map((msg) => {
          const key = msg.id ? `srv-${msg.id}` : `loc-${msg.clientMsgId || msg.localKey}`;
          const dateKey = getDateKey(msg.createdAt);
          const showDateDivider = dateKey && dateKey !== lastDateKey;
          if (dateKey) lastDateKey = dateKey;

          const dateDivider = showDateDivider ? (
            <div className="flex items-center justify-center my-2">
              <span className="px-3 py-0.5 rounded-full bg-slate-200/75 text-slate-600 text-[11px] font-medium">
                {formatDateLabel(msg.createdAt)}
              </span>
            </div>
          ) : null;

          if (msg.msgType === 'SYSTEM') {
            return (
              <div key={key}>
                {dateDivider}
                <div className="flex justify-center my-2">
                  <span className="px-3 py-1 rounded-full bg-slate-200/80 text-slate-600 text-xs">
                    {msg.content}
                  </span>
                </div>
              </div>
            );
          }

          const isMine = msg.senderId === currentUserId;
          const isBot = msg.senderRole === 'BOT';
          const isPending = msg.status === 'PENDING' || !msg.id;
          const isImage = !msg.isRecalled && msg.msgType === 'IMAGE' && msg.attachment;
          const hasImageCaption = Boolean(isImage && msg.content && msg.content !== msg.attachment.fileName);
          const isPureImage = Boolean(isImage && !msg.replyTo && !hasImageCaption);
          const isFile = !msg.isRecalled && msg.msgType === 'FILE' && msg.attachment;
          const isVoice = !msg.isRecalled && msg.msgType === 'VOICE' && msg.attachment;
          const isVideo = !msg.isRecalled && msg.msgType === 'VIDEO' && msg.attachment;
          const hasVideoCaption = Boolean(isVideo && msg.content && msg.content !== msg.attachment.fileName);
          const isPureVideo = Boolean(isVideo && !msg.replyTo && !hasVideoCaption);
          const editable = canEditMessage(msg, currentUserId, sessionClosed);
          const canAct = Boolean(msg.id) && !msg.isRecalled && !sessionClosed;
          const groupedReacts = groupReactions(msg.reactions || []);

          const timeText = msg.createdAt
            ? new Date(msg.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
            : '';

          const isFlashed = msg.id && flashMsgId === msg.id;

          return (
            <div
              key={key}
              ref={(el) => {
                if (msg.id && el) msgRefs.current[msg.id] = el;
              }}
            >
              {dateDivider}
              <div
                className={`group flex flex-col transition-colors duration-500 rounded-xl px-1 py-0.5 ${
                  isMine ? 'items-end' : 'items-start'
                } ${isFlashed ? 'bg-amber-100/80' : ''}`}
              >
                <div className={`text-[11px] text-slate-500 mb-1 px-1 flex items-center gap-1 ${!isMine ? 'pl-9' : ''}`}>
                  {isBot && <Bot className="w-3.5 h-3.5 text-violet-600" />}
                  <span className={isBot ? 'text-violet-700 font-medium' : ''}>
                    {isMine ? 'Bạn' : msg.senderName}
                  </span>
                  {msg.isPinned && !msg.isRecalled && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-600 font-medium">
                      <Pin className="w-3 h-3" /> Đã ghim
                    </span>
                  )}
                </div>

                <div className={`flex items-end gap-2 max-w-[85%] ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
                  {!isMine && (
                    <UserAvatar
                      name={msg.senderName}
                      avatarUrl={msg.senderAvatarUrl}
                      size="sm"
                      isBot={isBot}
                      className="mb-0.5"
                    />
                  )}
                  <div className="relative flex flex-col">
                    {msg.isRecalled ? (
                      <div className="flex items-center gap-1.5">
                        <div className="rounded-2xl px-3.5 py-2 text-xs italic text-slate-400 border border-dashed border-slate-300 bg-white/80">
                          Tin nhắn đã được thu hồi
                        </div>
                        {msg.id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRecallModalMsg(msg);
                            }}
                            className="p-1.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition"
                            title="Gỡ ở phía bạn"
                            aria-label="Gỡ tin nhắn đã thu hồi ở phía bạn"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ) : isPureImage ? (
                      <div
                        onDoubleClick={(e) => handleBubbleDoubleClick(e, msg, canAct)}
                        className="relative rounded-2xl overflow-hidden shadow-sm"
                      >
                        <img
                          src={attachmentsApi.getAuthorizedUrl(msg.attachment.url, false)}
                          alt={msg.attachment.fileName}
                          onClick={() => onPreviewImage?.(msg.attachment)}
                          className="block max-h-64 max-w-[260px] sm:max-w-xs rounded-2xl object-cover cursor-pointer hover:opacity-95 transition bg-slate-200"
                        />
                        <div className="absolute bottom-2 right-2 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-[2px] text-[10px] text-white/95">
                          {msg.editedAt && <span className="italic">(đã chỉnh sửa)</span>}
                          <span>{timeText}</span>
                          {isMine && renderDeliveryStatus(msg)}
                        </div>
                      </div>
                    ) : isPureVideo ? (
                      <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                        <div
                          onDoubleClick={(e) => handleBubbleDoubleClick(e, msg, canAct)}
                          className="relative inline-block rounded-2xl overflow-hidden shadow-sm bg-black leading-none"
                        >
                          <video
                            controls
                            playsInline
                            preload="metadata"
                            src={`${attachmentsApi.getAuthorizedUrl(msg.attachment.url, false)}#t=0.001`}
                            className="block w-auto h-auto max-h-80 max-w-[240px] sm:max-w-[280px] rounded-2xl bg-black"
                          />
                          <a
                            href={attachmentsApi.getAuthorizedUrl(msg.attachment.url, true)}
                            download={msg.attachment.fileName}
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/45 hover:bg-black/70 text-white backdrop-blur-[2px] transition"
                            title={`Tải ${msg.attachment.fileName}`}
                            aria-label="Tải video"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>
                        <div className="mt-1 px-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                          {msg.editedAt && <span className="italic">(đã chỉnh sửa)</span>}
                          <span>{timeText}</span>
                          {isMine && renderDeliveryStatus(msg, true)}
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={(e) => {
                          if (!canAct || !msg.id) return;
                          if (e.target.closest('a, button, audio, video, input')) return;
                          e.stopPropagation();
                          setActiveActionMsgId((cur) => (cur === msg.id ? null : msg.id));
                        }}
                        onDoubleClick={(e) => handleBubbleDoubleClick(e, msg, canAct)}
                        className={`rounded-2xl text-sm shadow-sm break-words ${
                          isImage || isVideo ? 'overflow-hidden p-0' : 'px-3.5 py-2'
                        } ${
                          isMine
                            ? isPending
                              ? 'bg-amber-500 text-white rounded-br-sm'
                              : `${bubbleMineCls} rounded-br-sm`
                            : isBot
                            ? 'bg-violet-50/95 text-slate-800 border border-violet-200 rounded-bl-sm'
                            : 'bg-white/95 text-slate-800 border border-slate-200 rounded-bl-sm'
                        }`}
                      >
                        {msg.replyTo && (
                          <div className={isImage || isVideo ? 'px-3 pt-2.5 pb-1.5' : ''}>
                            <button
                              type="button"
                              onClick={() => scrollToMessage(msg.replyTo.id)}
                              className={`w-full text-left ${isImage || isVideo ? '' : 'mb-1.5'} px-2.5 py-1.5 rounded-lg border-l-4 text-xs transition ${
                                isMine
                                  ? 'bg-white/15 border-white/70 text-white/95 hover:bg-white/25'
                                  : 'bg-slate-100 border-indigo-500 text-slate-700 hover:bg-slate-200/70'
                              }`}
                            >
                              <div className="font-semibold text-[11px] truncate">{msg.replyTo.senderName}</div>
                              <div className="truncate opacity-85">{msg.replyTo.content}</div>
                            </button>
                          </div>
                        )}

                        {isImage && (
                          <div>
                            <img
                              src={attachmentsApi.getAuthorizedUrl(msg.attachment.url, false)}
                              alt={msg.attachment.fileName}
                              onClick={() => onPreviewImage?.(msg.attachment)}
                              className="block w-full max-h-64 max-w-[260px] sm:max-w-xs object-cover cursor-pointer hover:opacity-95 transition bg-slate-200"
                            />
                            {hasImageCaption && (
                              <p className="whitespace-pre-wrap px-3.5 pt-2">
                                {renderLinkedText(msg.content, searchQuery, isMine)}
                              </p>
                            )}
                          </div>
                        )}

                        {isVoice && (
                          <VoiceMessagePlayer attachment={msg.attachment} isMine={isMine} />
                        )}

                        {isVideo && (
                          <div>
                            <div className="relative bg-black leading-none">
                              <video
                                controls
                                playsInline
                                preload="metadata"
                                src={`${attachmentsApi.getAuthorizedUrl(msg.attachment.url, false)}#t=0.001`}
                                className="block w-auto h-auto max-h-80 max-w-[240px] sm:max-w-[280px] bg-black"
                              />
                              <a
                                href={attachmentsApi.getAuthorizedUrl(msg.attachment.url, true)}
                                download={msg.attachment.fileName}
                                onClick={(e) => e.stopPropagation()}
                                className="absolute top-2 right-2 p-1.5 rounded-full bg-black/45 hover:bg-black/70 text-white backdrop-blur-[2px] transition"
                                title={`Tải ${msg.attachment.fileName}`}
                                aria-label="Tải video"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                            </div>
                            {hasVideoCaption && (
                              <p className="whitespace-pre-wrap px-3.5 pt-2">
                                {renderLinkedText(msg.content, searchQuery, isMine)}
                              </p>
                            )}
                          </div>
                        )}

                        {isFile && (
                          <div className="space-y-1.5">
                            <a
                              href={attachmentsApi.getAuthorizedUrl(msg.attachment.url, true)}
                              download={msg.attachment.fileName}
                              className={`flex items-center gap-2.5 p-2 rounded-xl border transition ${
                                isMine
                                  ? 'bg-white/15 border-white/25 hover:bg-white/25 text-white'
                                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                              }`}
                            >
                              <FileText className="w-5 h-5 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium truncate">{msg.attachment.fileName}</div>
                                <div className={`text-[10px] ${isMine ? 'text-white/75' : 'text-slate-400'}`}>
                                  {formatFileSize(msg.attachment.fileSize)}
                                </div>
                              </div>
                              <Download className="w-4 h-4 shrink-0" />
                            </a>
                            {msg.content && msg.content !== msg.attachment.fileName && (
                              <p className="whitespace-pre-wrap">
                                {renderLinkedText(msg.content, searchQuery, isMine)}
                              </p>
                            )}
                          </div>
                        )}

                        {!isImage && !isFile && !isVoice && !isVideo && (
                          <p className="whitespace-pre-wrap">
                            {renderLinkedText(msg.content, searchQuery, isMine)}
                          </p>
                        )}

                        <div
                          className={`flex items-center justify-end gap-1.5 text-[10px] ${
                            isImage || isVideo ? 'px-3.5 py-1.5' : 'mt-1'
                          } ${
                            isMine ? 'text-white/85' : 'text-slate-400'
                          }`}
                        >
                          {msg.editedAt && <span className="italic">(đã chỉnh sửa)</span>}
                          <span>{timeText}</span>
                          {isMine && renderDeliveryStatus(msg)}
                        </div>
                      </div>
                    )}

                    {groupedReacts.length > 0 && !msg.isRecalled && (
                      <div className={`flex flex-wrap gap-1 mt-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
                        {groupedReacts.map((gr) => (
                          <button
                            key={gr.emoji}
                            type="button"
                            disabled={sessionClosed}
                            onClick={() => msg.id && onToggleReaction?.(msg.id, gr.emoji)}
                            title={gr.users.join(', ')}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] border shadow-sm transition ${
                              gr.mine
                                ? 'bg-indigo-50 border-indigo-300 text-indigo-700 font-semibold'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span>{gr.emoji}</span>
                            <span>{gr.count}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Thanh thao tac nhanh khi hover (desktop) hoac cham vao tin nhan (mobile) */}
                  {canAct && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`relative flex items-center gap-0.5 transition-opacity shrink-0 ${
                        openReactionForId === msg.id || activeActionMsgId === msg.id
                          ? 'opacity-100'
                          : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setOpenReactionForId((cur) => (cur === msg.id ? null : msg.id))
                        }
                        className="p-1.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                        title="Thả cảm xúc"
                      >
                        <SmilePlus className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onReply?.(msg)}
                        className="p-1.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                        title="Trả lời"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const nextPin = !msg.isPinned;
                          onTogglePin?.(msg.id, nextPin);
                          showToast(nextPin ? 'Đã ghim tin nhắn' : 'Đã bỏ ghim tin nhắn', 'info', 2200);
                        }}
                        className={`p-1.5 rounded-full hover:bg-slate-200 ${
                          msg.isPinned
                            ? 'text-amber-600'
                            : 'text-slate-400 hover:text-amber-600'
                        }`}
                        title={msg.isPinned ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn'}
                      >
                        {msg.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      </button>

                      {msg.content && (
                        <button
                          type="button"
                          onClick={() => handleCopy(msg)}
                          className="p-1.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                          title="Sao chép nội dung"
                        >
                          {copiedMsgId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}

                      {editable && (
                        <button
                          type="button"
                          onClick={() => onEdit?.(msg)}
                          className="p-1.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-indigo-600"
                          title="Chỉnh sửa (trong 15 phút)"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {msg.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpenReactionForId(null);
                            setActiveActionMsgId(null);
                            setRecallModalMsg(msg);
                          }}
                          className="p-1.5 rounded-full hover:bg-rose-100 text-slate-400 hover:text-rose-600"
                          title={isMine ? 'Thu hồi tin nhắn' : 'Gỡ ở phía bạn'}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {openReactionForId === msg.id && (
                        <div
                          className={`absolute bottom-full mb-1 z-20 flex items-center gap-1 px-2 py-1 rounded-full bg-white shadow-lg border border-slate-200 ${
                            isMine ? 'right-0' : 'left-0'
                          }`}
                        >
                          {QUICK_REACTIONS.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => {
                                onToggleReaction?.(msg.id, em);
                                setOpenReactionForId(null);
                              }}
                              className="w-7 h-7 rounded-full hover:bg-slate-100 text-base flex items-center justify-center transition transform hover:scale-125"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {typingUserName && (
          <div className="flex items-center gap-2 text-xs text-slate-500 px-2 pt-1">
            <span className="inline-flex gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-bounce" />
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-bounce [animation-delay:120ms]" />
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-bounce [animation-delay:240ms]" />
            </span>
            <span>{typingUserName} đang nhập tin nhắn...</span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {showScrollBottom && (
        <button
          type="button"
          onClick={() => {
            setShowScrollBottom(false);
            bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
          }}
          className="absolute bottom-4 right-5 z-10 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-slate-300 shadow-lg text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowDown className="w-3.5 h-3.5 text-indigo-600" />
          <span>Xuống mới nhất</span>
        </button>
      )}

      {/* Hop thoai chon 2 che do thu hoi giong Messenger */}
      {recallModalMsg && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-3 sm:p-4"
          onClick={() => setRecallModalMsg(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Bạn muốn thu hồi tin nhắn này ở phía ai?
              </h3>
              <button
                type="button"
                onClick={() => setRecallModalMsg(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2">
              {recallModalMsg.senderId === currentUserId &&
                !recallModalMsg.isRecalled &&
                !sessionClosed && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = recallModalMsg.id;
                      setRecallModalMsg(null);
                      onRecall?.(id, 'EVERYONE');
                      showToast('Đã thu hồi tin nhắn với cả hai bên', 'info', 2500);
                    }}
                    className="w-full text-left p-3 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100/80 transition"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-rose-700">
                      <RotateCcw className="w-4 h-4 shrink-0" />
                      <span>Thu hồi với mọi người (Cả 2 bên)</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Tin nhắn này sẽ bị thu hồi với cả hai bên và hiển thị dòng &quot;Tin nhắn đã được thu hồi&quot;.
                    </p>
                  </button>
                )}

              <button
                type="button"
                onClick={() => {
                  const id = recallModalMsg.id;
                  setRecallModalMsg(null);
                  onRecall?.(id, 'SELF');
                  showToast('Đã gỡ tin nhắn ở phía bạn', 'info', 2500);
                }}
                className="w-full text-left p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 transition"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Trash2 className="w-4 h-4 shrink-0 text-slate-600" />
                  <span>Thu hồi ở phía bạn</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Tin nhắn này sẽ bị xóa khỏi màn hình của bạn. Người kia vẫn thấy tin nhắn này bình thường.
                </p>
              </button>
            </div>

            <div className="px-3 pb-3 flex justify-end">
              <button
                type="button"
                onClick={() => setRecallModalMsg(null)}
                className="px-4 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
