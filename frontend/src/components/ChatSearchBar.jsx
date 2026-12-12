import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';

/**
 * Thanh tim kiem tin nhan trong phien kem bo dem ket qua va dieu huong Len/Xuong
 */
export default function ChatSearchBar({
  query,
  onChangeQuery,
  matchCount,
  activeIndex,
  onPrev,
  onNext,
  onClose
}) {
  return (
    <div className="px-4 py-2 bg-amber-50/70 border-b border-amber-200 flex items-center gap-2">
      <Search className="w-4 h-4 text-slate-500 shrink-0" />
      <input
        type="text"
        autoFocus
        value={query}
        onChange={(e) => onChangeQuery(e.target.value)}
        placeholder="Tìm kiếm nội dung tin nhắn trong phiên..."
        className="flex-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
      />
      {query.trim() && (
        <span className="text-[11px] text-slate-600 font-medium min-w-[48px] text-center">
          {matchCount === 0 ? '0/0' : `${activeIndex + 1}/${matchCount}`}
        </span>
      )}
      <button
        type="button"
        disabled={matchCount === 0}
        onClick={onPrev}
        className="p-1 rounded-md hover:bg-amber-100 text-slate-600 disabled:opacity-40"
        title="Kết quả trước"
      >
        <ChevronUp className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={matchCount === 0}
        onClick={onNext}
        className="p-1 rounded-md hover:bg-amber-100 text-slate-600 disabled:opacity-40"
        title="Kết quả tiếp theo"
      >
        <ChevronDown className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onClose}
        className="p-1 rounded-md hover:bg-amber-100 text-slate-500"
        title="Đóng tìm kiếm"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
