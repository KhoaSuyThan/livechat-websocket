import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Paperclip,
  Smile,
  Mic,
  Square,
  Trash2,
  Zap,
  X,
  Reply,
  Pencil,
  FileText,
  Film,
  Settings
} from 'lucide-react';
import { attachmentsApi } from '../services/api';

const EMOJI_LIST = [
  '😀', '😂', '🥹', '😊', '😍', '🤩',
  '😘', '😎', '🤔', '😮', '😢', '😭',
  '😡', '🙏', '👍', '👎', '👏', '🤝',
  '❤️', '🧡', '💛', '💚', '💙', '💜',
  '🔥', '✨', '🎉', '✅', '❌', '⚠️',
  '📦', '💳', '🛠️', '📞', '⏰', '☕'
];

const IMAGE_EXT_REGEX = /\.(png|jpe?g|jfif|gif|webp|bmp|avif)$/i;
const VIDEO_EXT_REGEX = /\.(mp4|mov|m4v|3gp|webm)$/i;
const MAX_REGULAR_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_FILE_BYTES = 25 * 1024 * 1024;   // 25 MB

function isImageFile(file) {
  return Boolean(file?.type?.startsWith('image/') || IMAGE_EXT_REGEX.test(file?.name || ''));
}

function isVideoFile(file) {
  if (isImageFile(file)) return false;
  return Boolean(file?.type?.startsWith('video/') || VIDEO_EXT_REGEX.test(file?.name || ''));
}

function formatFileSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimer(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Thanh soan tin nhan chuan Messenger/Zalo:
 * - Gui Text, Dan anh (Ctrl+V), chon nhieu Anh (.png/.jpg/.jfif/...) hoac Tep <= 5MB
 * - Ghi am Voice Message bang MediaRecorder
 * - Popover chon Emoji, Banner Reply / Edit, Goi y Quick Reply ('/') cho Nhan vien
 */
export default function ChatComposer({
  session,
  userRole,
  disabled,
  placeholder,
  theme,
  wallpaper,
  quickReplies = [],
  replyingTo,
  editingMsg,
  draft = '',
  onDraftChange,
  droppedBatch,
  onClearDroppedBatch,
  onCancelReply,
  onCancelEdit,
  onSaveEdit,
  onSendMessage,
  onNotifyTyping,
  onOpenQuickReplyModal
}) {
  const [text, setText] = useState(() => draft || '');
  const [pendingFiles, setPendingFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showSlashMenu, setShowSlashMenu] = useState(false);

  // Trang thai ghi am Voice
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const fileInputRef = useRef(null);
  const inputRef = useRef(null);

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const recordSecondsRef = useRef(0);
  const discardOnStopRef = useRef(false);

  const accentBtnCls = theme?.accentBtn || 'bg-indigo-600 hover:bg-indigo-700 text-white';
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // Khoi phuc ban nhap & don trang thai tam khi chuyen phien chat
  useEffect(() => {
    setPendingFiles((prev) => {
      prev.forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl));
      return [];
    });
    setShowSlashMenu(false);
    setShowEmojiPicker(false);
    setError('');
    if (!editingMsg) {
      setText(draftRef.current || '');
    }
  }, [session?.id]);

  useEffect(() => {
    if (editingMsg) {
      setText(editingMsg.content || '');
      setPendingFiles((prev) => {
        prev.forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl));
        return [];
      });
      setShowEmojiPicker(false);
      setShowSlashMenu(false);
      inputRef.current?.focus();
    } else {
      setText(draftRef.current || '');
    }
  }, [editingMsg]);

  useEffect(() => {
    if (replyingTo) {
      inputRef.current?.focus();
    }
  }, [replyingTo]);

  // Tu dong gian chieu cao textarea theo noi dung (toi da ~5 dong)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text, session?.id]);

  // Nhan tap tin duoc keo tha tu khung chat
  useEffect(() => {
    if (!droppedBatch || !droppedBatch.files?.length) return;
    appendFiles(droppedBatch.files);
    onClearDroppedBatch?.();
  }, [droppedBatch]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const appendFiles = (fileList) => {
    setError('');
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const validItems = [];
    for (const f of incoming) {
      const img = isImageFile(f);
      const vid = isVideoFile(f);
      const limitBytes = vid ? MAX_VIDEO_FILE_BYTES : MAX_REGULAR_FILE_BYTES;
      const limitLabel = vid ? '25 MB' : '10 MB';
      if (f.size > limitBytes) {
        setError(`Tệp "${f.name}" vượt quá giới hạn ${limitLabel}.`);
        continue;
      }
      validItems.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file: f,
        isImage: img,
        isVideo: vid,
        previewUrl: img ? URL.createObjectURL(f) : ''
      });
    }

    if (validItems.length > 0) {
      setPendingFiles((prev) => [...prev, ...validItems]);
      setShowEmojiPicker(false);
      inputRef.current?.focus();
    }
  };

  const removePendingFile = (id) => {
    setPendingFiles((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((x) => x.id !== id);
    });
  };

  const filteredQuickReplies = useMemo(() => {
    if (userRole !== 'AGENT' || !showSlashMenu) return [];
    const q = text.trim().toLowerCase();
    if (!q.startsWith('/')) return quickReplies;
    return quickReplies.filter(
      (item) =>
        item.shortcut.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q)
    );
  }, [userRole, showSlashMenu, text, quickReplies]);

  const handlePaste = (e) => {
    if (disabled || editingMsg) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    const pasted = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          const named = file.name && file.name !== 'image.png'
            ? file
            : new File([file], `pasted-${Date.now()}.png`, { type: file.type || 'image/png' });
          pasted.push(named);
        }
      }
    }
    if (pasted.length > 0) {
      e.preventDefault();
      appendFiles(pasted);
    }
  };

  const updateComposerText = (val) => {
    setText(val);
    if (!editingMsg && session?.id) {
      onDraftChange?.(session.id, val);
    }
  };

  const handleTextChange = (val) => {
    updateComposerText(val);
    setError('');
    if (userRole === 'AGENT' && !editingMsg && val.startsWith('/')) {
      setShowSlashMenu(true);
    } else {
      setShowSlashMenu(false);
    }
    if (!disabled && session?.status === 'ACTIVE' && val.trim()) {
      onNotifyTyping?.(session.id);
    }
  };

  const applyQuickReply = (qr) => {
    updateComposerText(qr.content);
    setShowSlashMenu(false);
    inputRef.current?.focus();
  };

  const buildReplyPreview = () => {
    if (!replyingTo) return null;
    return {
      id: replyingTo.id,
      senderName: replyingTo.senderName,
      content:
        replyingTo.msgType === 'VOICE'
          ? '[Tin nhắn thoại]'
          : replyingTo.msgType === 'VIDEO'
            ? `[Video] ${replyingTo.content || ''}`.trim()
            : replyingTo.content,
      msgType: replyingTo.msgType,
      isRecalled: replyingTo.isRecalled
    };
  };

  // Bat dau ghi am Voice Message
  const startRecording = async () => {
    setError('');
    if (disabled || !session || isRecording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Trình duyệt hiện tại không hỗ trợ ghi âm.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      const chosenMime = candidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);

      audioChunksRef.current = [];
      discardOnStopRef.current = false;
      recordSecondsRef.current = 0;
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);

        if (discardOnStopRef.current || audioChunksRef.current.length === 0) {
          audioChunksRef.current = [];
          return;
        }

        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        audioChunksRef.current = [];

        if (blob.size === 0) return;
        const duration = Math.max(1, recordSecondsRef.current);
        const voiceFile = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });

        setUploading(true);
        try {
          const att = await attachmentsApi.upload(session.id, voiceFile, { durationSeconds: duration });
          onSendMessage(session.id, 'Tin nhắn thoại', {
            msgType: 'VOICE',
            attachmentId: att.id,
            attachment: att,
            replyToMsgId: replyingTo?.id || null,
            replyTo: buildReplyPreview()
          });
          onCancelReply?.();
        } catch (err) {
          setError(err.message);
        } finally {
          setUploading(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);

      recordTimerRef.current = setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
        if (recordSecondsRef.current >= 180) {
          recorder.stop();
        }
      }, 1000);
    } catch {
      setError('Không truy cập được micro. Vui lòng cấp quyền micro trên trình duyệt.');
    }
  };

  const stopRecording = (discard = false) => {
    discardOnStopRef.current = discard;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      setIsRecording(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (disabled || !session || uploading) return;
    setError('');

    if (editingMsg) {
      if (!text.trim()) return;
      onSaveEdit(session.id, editingMsg.id, text.trim());
      setText('');
      onCancelEdit?.();
      return;
    }

    const replyPreview = buildReplyPreview();

    if (pendingFiles.length > 0) {
      setUploading(true);
      try {
        const caption = text.trim();
        for (let i = 0; i < pendingFiles.length; i++) {
          const item = pendingFiles[i];
          const att = await attachmentsApi.upload(session.id, item.file);
          const msgType = att.isImage ? 'IMAGE' : att.isVideo ? 'VIDEO' : att.isAudio ? 'VOICE' : 'FILE';
          const contentText = i === 0 && caption ? caption : att.fileName;
          onSendMessage(session.id, contentText, {
            msgType,
            attachmentId: att.id,
            attachment: att,
            replyToMsgId: i === 0 ? replyingTo?.id || null : null,
            replyTo: i === 0 ? replyPreview : null
          });
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        }
        setPendingFiles([]);
        updateComposerText('');
        onCancelReply?.();
      } catch (err) {
        setError(err.message);
      } finally {
        setUploading(false);
      }
      return;
    }

    if (!text.trim()) return;
    onSendMessage(session.id, text.trim(), {
      msgType: 'TEXT',
      replyToMsgId: replyingTo?.id || null,
      replyTo: replyPreview
    });
    updateComposerText('');
    setShowSlashMenu(false);
    onCancelReply?.();
  };

  return (
    <div className="relative border-t border-slate-200 bg-white">
      {/* Banner Reply hoac Edit */}
      {(replyingTo || editingMsg) && (
        <div className="px-3 py-2 bg-indigo-50/80 border-b border-indigo-100 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {editingMsg ? (
              <Pencil className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            ) : (
              <Reply className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 truncate">
                {editingMsg
                  ? 'Đang chỉnh sửa tin nhắn'
                  : `Đang trả lời ${replyingTo.senderName}`}
              </div>
              <div className="text-slate-500 truncate">
                {editingMsg
                  ? editingMsg.content
                  : replyingTo.msgType === 'IMAGE'
                    ? '[Hình ảnh]'
                    : replyingTo.msgType === 'FILE'
                      ? `[Tệp] ${replyingTo.content}`
                      : replyingTo.msgType === 'VOICE'
                        ? '[Tin nhắn thoại]'
                        : replyingTo.msgType === 'VIDEO'
                          ? `[Video] ${replyingTo.content || ''}`.trim()
                          : replyingTo.content}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={editingMsg ? onCancelEdit : onCancelReply}
            className="p-1 rounded-md hover:bg-indigo-100 text-slate-500 shrink-0"
            title="Hủy"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Preview nhieu anh / tep dang chon gui */}
      {pendingFiles.length > 0 && (
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2">
          {pendingFiles.map((item) => (
            <div
              key={item.id}
              className="relative flex items-center gap-2 pr-7 pl-2 py-1.5 rounded-xl bg-white border border-slate-200 max-w-[220px]"
            >
              {item.previewUrl ? (
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              ) : item.isVideo ? (
                <div className="w-9 h-9 rounded-lg bg-violet-100 text-violet-600 flex items-center justify-center shrink-0">
                  <Film className="w-4 h-4" />
                </div>
              ) : (
                <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-800 truncate">
                  {item.file.name}
                </div>
                <div className="text-[10px] text-slate-500">
                  {formatFileSize(item.file.size)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => removePendingFile(item.id)}
                className="absolute top-1 right-1 p-0.5 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-700"
                title="Bỏ tệp này"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="px-3 py-1.5 bg-rose-50 text-rose-600 text-xs border-b border-rose-100 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="underline">
            Đóng
          </button>
        </div>
      )}

      {/* Popup Goi y cau tra loi mau (go '/') cho Nhan vien */}
      {userRole === 'AGENT' && showSlashMenu && (
        <div className="absolute bottom-full left-3 mb-2 w-96 max-w-[92vw] bg-white rounded-xl shadow-xl border border-slate-200 z-30 overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-500" /> Câu trả lời mẫu
            </span>
            {onOpenQuickReplyModal && (
              <button
                type="button"
                onClick={() => {
                  setShowSlashMenu(false);
                  onOpenQuickReplyModal();
                }}
                className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline"
              >
                <Settings className="w-3 h-3" /> Quản lý mẫu
              </button>
            )}
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
            {filteredQuickReplies.length === 0 ? (
              <div className="p-3 text-xs text-slate-400 text-center">
                Không tìm thấy mẫu câu phù hợp.
              </div>
            ) : (
              filteredQuickReplies.map((qr) => (
                <button
                  key={qr.id}
                  type="button"
                  onClick={() => applyQuickReply(qr)}
                  className="w-full text-left px-3 py-2 hover:bg-indigo-50 transition"
                >
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-mono text-[11px] font-semibold">
                      {qr.shortcut}
                    </span>
                    <span className="text-xs font-medium text-slate-800">{qr.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {qr.content}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Popover chon Emoji */}
      {showEmojiPicker && (
        <div className="absolute bottom-full right-3 mb-2 w-72 max-w-[92vw] bg-white rounded-2xl shadow-2xl border border-slate-200 z-30 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 bg-slate-50">
            <span className="text-xs font-semibold text-slate-700">Chọn Emoji</span>
            <button
              type="button"
              onClick={() => setShowEmojiPicker(false)}
              className="p-1 rounded-md hover:bg-slate-200 text-slate-500"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-2.5 grid grid-cols-6 gap-1.5 max-h-60 overflow-y-auto">
            {EMOJI_LIST.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  updateComposerText(text + em);
                  inputRef.current?.focus();
                }}
                className="h-9 rounded-lg hover:bg-slate-100 text-xl flex items-center justify-center transition"
              >
                {em}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Giao dien khi dang ghi am Voice */}
      {isRecording ? (
        <div className="p-2.5 flex items-center justify-between gap-3 bg-rose-50/80">
          <div className="flex items-center gap-2.5 text-rose-700 text-xs font-semibold">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
            <span>Đang ghi âm tin nhắn thoại... {formatTimer(recordSeconds)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stopRecording(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hủy</span>
            </button>
            <button
              type="button"
              onClick={() => stopRecording(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Gửi thoại</span>
            </button>
          </div>
        </div>
      ) : (
        /* Thanh nhap lieu chinh (doi mau dong bo theo anh nen khung chat + safe-area iOS) */
        <form
          onSubmit={handleSubmit}
          className={`p-2 sm:p-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-end gap-1 sm:gap-1.5 border-t transition-colors ${wallpaper?.composerCls || 'bg-white border-slate-200'}`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            accept="image/*,video/*,.mp4,.mov,.m4v,.3gp,.jfif,.bmp,.avif,.pdf,.txt,.zip,.csv,.doc,.docx,.xls,.xlsx,.mp3,.wav,.ogg,.m4a,.webm"
            onChange={(e) => {
              if (e.target.files?.length) appendFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {!editingMsg && (
            <>
              <button
                type="button"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                className="p-2 rounded-xl text-slate-500 hover:text-indigo-600 hover:bg-slate-100 disabled:opacity-40 transition"
                title="Đính kèm ảnh, video MP4 (≤25MB) hoặc tệp (≤10MB)"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={disabled || uploading}
                onClick={startRecording}
                className="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40 transition"
                title="Gửi tin nhắn thoại (Voice)"
              >
                <Mic className="w-4 h-4" />
              </button>

              {userRole === 'AGENT' && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setShowSlashMenu((v) => !v)}
                  className={`p-2 rounded-xl transition disabled:opacity-40 ${showSlashMenu
                    ? 'bg-amber-100 text-amber-700'
                    : 'text-slate-500 hover:text-amber-600 hover:bg-slate-100'
                    }`}
                  title="Câu trả lời mẫu (hoặc gõ /)"
                >
                  <Zap className="w-4 h-4" />
                </button>
              )}
            </>
          )}

          <button
            type="button"
            disabled={disabled}
            onClick={() => setShowEmojiPicker((v) => !v)}
            className={`p-2 rounded-xl transition disabled:opacity-40 ${showEmojiPicker
              ? 'bg-indigo-100 text-indigo-700'
              : 'text-slate-500 hover:text-indigo-600 hover:bg-slate-100'
              }`}
            title="Chèn Emoji"
          >
            <Smile className="w-4 h-4" />
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            maxLength={2000}
            disabled={disabled}
            value={text}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder={
              pendingFiles.length > 0
                ? 'Thêm chú thích cho tệp (tùy chọn) rồi nhấn Gửi...'
                : placeholder
            }
            className="flex-1 min-w-0 px-3 sm:px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-base sm:text-sm leading-5 max-h-32 overflow-y-auto resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
          />

          <button
            type="submit"
            disabled={disabled || uploading || (!text.trim() && pendingFiles.length === 0)}
            className={`px-3 sm:px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0 ${accentBtnCls}`}
            aria-label={uploading ? 'Đang tải lên' : editingMsg ? 'Lưu' : 'Gửi tin nhắn'}
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">{uploading ? 'Đang tải...' : editingMsg ? 'Lưu' : 'Gửi'}</span>
          </button>
        </form>
      )}
    </div>
  );
}
