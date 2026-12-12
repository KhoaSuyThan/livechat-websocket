import { useState } from 'react';
import { Plus, Trash2, X, Zap } from 'lucide-react';
import { quickRepliesApi } from '../services/api';

/**
 * Modal quan ly cau tra loi mau (/shortcut) cho Nhan vien ho tro
 */
export default function QuickReplyModal({ isOpen, onClose, quickReplies, onRefresh }) {
  const [shortcut, setShortcut] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await quickRepliesApi.create({ shortcut, title, content });
      setShortcut('');
      setTitle('');
      setContent('');
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await quickRepliesApi.remove(id);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-500" />
            <h3 className="font-semibold text-sm text-slate-900">
              Quản lý câu trả lời mẫu (gõ / trong khung chat)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          <form onSubmit={handleCreate} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">Thêm mẫu câu mới</div>
            {error && <div className="text-xs text-rose-600">{error}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={shortcut}
                onChange={(e) => setShortcut(e.target.value)}
                placeholder="Phím tắt (vd: /baogia)"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Tiêu đề ngắn gọn"
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Nội dung tin nhắn mẫu..."
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{saving ? 'Đang lưu...' : 'Thêm'}</span>
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {quickReplies.length === 0 ? (
              <div className="p-4 text-xs text-slate-400 text-center">Chưa có mẫu câu nào.</div>
            ) : (
              quickReplies.map((qr) => (
                <div key={qr.id} className="p-3 bg-white hover:bg-slate-50 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono text-xs font-semibold">
                        {qr.shortcut}
                      </span>
                      <span className="text-xs font-semibold text-slate-800">{qr.title}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{qr.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(qr.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                    title="Xóa mẫu câu"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
