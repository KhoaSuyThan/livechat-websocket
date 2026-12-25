import { useMemo, useState } from 'react';
import { Download, ExternalLink, FileText, Film, Image as ImageIcon, Link2, Mic, X } from 'lucide-react';
import { attachmentsApi } from '../services/api';
import VoiceMessagePlayer from './VoiceMessagePlayer';

const URL_EXTRACT_REGEX = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;

function formatFileSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Kho luu tru Anh / Tep / Ghi am / Link trong phien chat (kieu Messenger/Zalo)
 */
export default function SessionMediaDrawer({
  isOpen,
  onClose,
  messages = [],
  onPreviewImage,
  onJumpToMessage
}) {
  const [tab, setTab] = useState('IMAGE');

  const { images, videos, files, voices, links } = useMemo(() => {
    const imgs = [];
    const vids = [];
    const fls = [];
    const vcs = [];
    const lnks = [];

    for (const m of messages) {
      if (!m.id || m.isRecalled || m.msgType === 'SYSTEM') continue;
      if (m.msgType === 'IMAGE' && m.attachment) {
        imgs.push({ msg: m, att: m.attachment });
      } else if (m.msgType === 'VIDEO' && m.attachment) {
        vids.push({ msg: m, att: m.attachment });
      } else if (m.msgType === 'FILE' && m.attachment) {
        fls.push({ msg: m, att: m.attachment });
      } else if (m.msgType === 'VOICE' && m.attachment) {
        vcs.push({ msg: m, att: m.attachment });
      }
      if (m.content) {
        const found = m.content.match(URL_EXTRACT_REGEX);
        if (found) {
          for (const raw of found) {
            const href = raw.startsWith('http') ? raw : `https://${raw}`;
            lnks.push({ msg: m, url: raw, href });
          }
        }
      }
    }

    return {
      images: imgs.reverse(),
      videos: vids.reverse(),
      files: fls.reverse(),
      voices: vcs.reverse(),
      links: lnks.reverse()
    };
  }, [messages]);

  if (!isOpen) return null;

  const tabs = [
    { id: 'IMAGE', label: 'Ảnh', count: images.length, Icon: ImageIcon },
    { id: 'VIDEO', label: 'Video', count: videos.length, Icon: Film },
    { id: 'FILE', label: 'Tệp', count: files.length, Icon: FileText },
    { id: 'VOICE', label: 'Thoại', count: voices.length, Icon: Mic },
    { id: 'LINK', label: 'Link', count: links.length, Icon: Link2 }
  ];

  return (
    <aside className="fixed inset-0 z-40 w-full md:static md:inset-auto md:w-80 bg-white border-l border-slate-200 flex flex-col shrink-0">
      <div className="px-3.5 py-3 border-b border-slate-200 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-700">
          Kho lưu trữ phiên
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-5 gap-1 p-2 border-b border-slate-200 bg-slate-50">
        {tabs.map(({ id, label, count, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex flex-col items-center py-1.5 px-1 rounded-lg text-[11px] font-medium transition ${
              tab === id
                ? 'bg-white text-indigo-600 shadow-sm'
                : 'text-slate-500 hover:bg-slate-200/60'
            }`}
          >
            <Icon className="w-3.5 h-3.5 mb-0.5" />
            <span>
              {label} ({count})
            </span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {tab === 'IMAGE' && (
          images.length === 0 ? (
            <div className="text-xs text-slate-400 text-center py-8">Chưa có hình ảnh nào.</div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {images.map(({ msg, att }) => (
                <button
                  key={`${msg.id}-${att.id}`}
                  type="button"
                  onClick={() => onPreviewImage?.(att)}
                  className="aspect-square rounded-lg overflow-hidden border border-slate-200 hover:opacity-90 transition bg-slate-100"
                  title={att.fileName}
                >
                  <img
                    src={attachmentsApi.getAuthorizedUrl(att.url, false)}
                    alt={att.fileName}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )
        )}

        {tab === 'VIDEO' && (
          videos.length === 0 ? (
            <div className="text-xs text-slate-400 text-center py-8">Chưa có video nào.</div>
          ) : (
            <div className="space-y-3">
              {videos.map(({ msg, att }) => (
                <div
                  key={`${msg.id}-${att.id}`}
                  className="p-2 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5"
                >
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    src={attachmentsApi.getAuthorizedUrl(att.url, false)}
                    className="w-full max-h-48 rounded-lg bg-black"
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span className="truncate font-medium">{att.fileName}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onJumpToMessage?.(msg.id)}
                        className="text-indigo-600 hover:underline"
                      >
                        Xem tin
                      </button>
                      <a
                        href={attachmentsApi.getAuthorizedUrl(att.url, true)}
                        download={att.fileName}
                        className="text-slate-600 hover:text-indigo-600"
                        title="Tải xuống"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'FILE' && (
          files.length === 0 ? (
            <div className="text-xs text-slate-400 text-center py-8">Chưa có tệp đính kèm nào.</div>
          ) : (
            <div className="space-y-2">
              {files.map(({ msg, att }) => (
                <a
                  key={`${msg.id}-${att.id}`}
                  href={attachmentsApi.getAuthorizedUrl(att.url, true)}
                  download={att.fileName}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition"
                >
                  <FileText className="w-5 h-5 text-indigo-600 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-slate-800 truncate">
                      {att.fileName}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {formatFileSize(att.fileSize)} · {msg.senderName}
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-slate-400 shrink-0" />
                </a>
              ))}
            </div>
          )
        )}

        {tab === 'VOICE' && (
          voices.length === 0 ? (
            <div className="text-xs text-slate-400 text-center py-8">Chưa có tin nhắn thoại nào.</div>
          ) : (
            <div className="space-y-2.5">
              {voices.map(({ msg, att }) => (
                <div
                  key={`${msg.id}-${att.id}`}
                  className="p-2.5 rounded-xl border border-slate-200 bg-slate-50"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
                    <span className="font-medium text-slate-700">{msg.senderName}</span>
                    <button
                      type="button"
                      onClick={() => onJumpToMessage?.(msg.id)}
                      className="text-indigo-600 hover:underline"
                    >
                      Tới tin nhắn
                    </button>
                  </div>
                  <VoiceMessagePlayer attachment={att} isMine={false} />
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'LINK' && (
          links.length === 0 ? (
            <div className="text-xs text-slate-400 text-center py-8">Chưa có liên kết nào.</div>
          ) : (
            <div className="space-y-2">
              {links.map((item, idx) => (
                <div
                  key={`${item.msg.id}-${idx}`}
                  className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 space-y-1"
                >
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline break-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.url}</span>
                  </a>
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>Gửi bởi {item.msg.senderName}</span>
                    <button
                      type="button"
                      onClick={() => onJumpToMessage?.(item.msg.id)}
                      className="hover:text-slate-600"
                    >
                      Xem ngữ cảnh
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </aside>
  );
}
