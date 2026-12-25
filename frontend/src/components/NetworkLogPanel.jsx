import { X } from 'lucide-react';

/**
 * Bang hien thi Nhat ky goi tin WebSocket thoi gian thuc phuc vu trinh dien do an LTM
 */
export default function NetworkLogPanel({ logs, onClose }) {
  return (
    <aside className="fixed inset-0 z-40 w-full md:static md:inset-auto md:w-80 bg-slate-900 text-slate-100 border-l border-slate-800 flex flex-col shrink-0">
      <div className="px-3 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 truncate">
          Network Packet Log (WebSocket)
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] text-slate-400">{logs.length} gói</span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="md:hidden p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white"
              title="Đóng log gói tin"
              aria-label="Đóng bảng log"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5 font-mono text-[11px]">
        {logs.length === 0 && (
          <div className="text-slate-500 text-center py-4">Chưa có gói tin nào...</div>
        )}
        {logs.map((log) => {
          const dirBadge =
            log.direction === 'OUT'
              ? 'bg-sky-500/20 text-sky-300'
              : log.direction === 'IN'
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'bg-amber-500/20 text-amber-300';

          return (
            <div key={log.id} className="p-2 rounded bg-slate-800/70 border border-slate-700/60">
              <div className="flex items-center justify-between gap-1 mb-0.5">
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${dirBadge}`}>
                  {log.direction} · {log.type}
                </span>
                <span className="text-slate-500 text-[10px]">{log.time}</span>
              </div>
              {log.detail && <div className="text-slate-300 break-words">{log.detail}</div>}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
