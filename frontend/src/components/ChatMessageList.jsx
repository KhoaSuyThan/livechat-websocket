import { useEffect, useRef } from 'react';
import { Clock, Check, CheckCheck, Bot } from 'lucide-react';

/**
 * Danh sach tin nhan trong 1 phien chat:
 * - Phan biet bong bong Auto-Bot, Khach hang, Nhan vien va thong bao he thong
 * - Hien thi trang thai Outbox -> SENT (1 tich) -> DELIVERED (2 tich) -> READ (2 tich xanh)
 * - Hien thi dong "Dang nhap tin nhan..." real-time
 */
export default function ChatMessageList({ messages, currentUserId, typingUserName }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, typingUserName]);

  const renderDeliveryStatus = (msg) => {
    if (msg.status === 'PENDING' || !msg.id) {
      return (
        <span className="inline-flex items-center gap-0.5 font-medium">
          <Clock className="w-3 h-3" /> Chờ gửi (Outbox)
        </span>
      );
    }
    if (msg.status === 'READ') {
      return (
        <span className="inline-flex items-center gap-0.5 text-cyan-200 font-semibold" title={`#${msg.id} - Đã xem`}>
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
      <div className="flex-1 flex items-center justify-center text-slate-400 text-sm p-6">
        Chưa có tin nhắn nào trong phiên này.
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
      {messages.map((msg) => {
        const key = msg.id ? `srv-${msg.id}` : `loc-${msg.clientMsgId || msg.localKey}`;
        if (msg.msgType === 'SYSTEM') {
          return (
            <div key={key} className="flex justify-center my-2">
              <span className="px-3 py-1 rounded-full bg-slate-200/80 text-slate-600 text-xs">
                {msg.content}
              </span>
            </div>
          );
        }

        const isMine = msg.senderId === currentUserId;
        const isBot = msg.senderRole === 'BOT';
        const isPending = msg.status === 'PENDING' || !msg.id;
        const timeText = msg.createdAt
          ? new Date(msg.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
          : '';

        return (
          <div key={key} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
            <div className="text-[11px] text-slate-500 mb-1 px-1 flex items-center gap-1">
              {isBot && <Bot className="w-3.5 h-3.5 text-violet-600" />}
              <span className={isBot ? 'text-violet-700 font-medium' : ''}>
                {isMine ? 'Bạn' : msg.senderName}
              </span>
            </div>
            <div
              className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm shadow-sm break-words ${
                isMine
                  ? isPending
                    ? 'bg-amber-500 text-white rounded-br-sm'
                    : 'bg-indigo-600 text-white rounded-br-sm'
                  : isBot
                  ? 'bg-violet-50 text-slate-800 border border-violet-200 rounded-bl-sm'
                  : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm'
              }`}
            >
              <p className="whitespace-pre-wrap">{msg.content}</p>
              <div
                className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] ${
                  isMine ? 'text-white/85' : 'text-slate-400'
                }`}
              >
                <span>{timeText}</span>
                {isMine && renderDeliveryStatus(msg)}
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
  );
}
