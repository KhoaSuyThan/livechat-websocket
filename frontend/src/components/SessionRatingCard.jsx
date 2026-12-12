import { useState } from 'react';
import { Star, CheckCircle2 } from 'lucide-react';
import { sessionsApi } from '../services/api';

const RATING_LABELS = {
  1: 'Rất không hài lòng',
  2: 'Chưa hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng',
  5: 'Rất hài lòng'
};

/**
 * The danh gia muc do hai long (1-5 sao) sau khi phien ho tro da dong
 */
export default function SessionRatingCard({ session, isCustomer, onRated }) {
  const [hoverScore, setHoverScore] = useState(0);
  const [selectedScore, setSelectedScore] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!session || session.status !== 'CLOSED') return null;

  if (session.rating) {
    return (
      <div className="mx-4 my-2 p-3 rounded-xl bg-amber-50/90 border border-amber-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="text-xs font-semibold text-slate-800">
            Đánh giá từ khách hàng:
          </span>
          <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className={`w-4 h-4 ${
                  star <= session.rating
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-slate-300'
                }`}
              />
            ))}
          </div>
          <span className="text-xs font-medium text-amber-800">
            ({session.rating}/5 · {RATING_LABELS[session.rating] || ''})
          </span>
        </div>
        {session.ratingComment && (
          <div className="text-xs text-slate-600 italic w-full sm:w-auto">
            &ldquo;{session.ratingComment}&rdquo;
          </div>
        )}
      </div>
    );
  }

  if (!isCustomer) {
    return (
      <div className="mx-4 my-2 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-500 text-center">
        Phiên hỗ trợ đã đóng. Đang chờ khách hàng gửi đánh giá hài lòng.
      </div>
    );
  }

  const displayScore = hoverScore || selectedScore;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const updated = await sessionsApi.rate(session.id, selectedScore, comment.trim() || null);
      onRated?.(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-4 my-2 p-3.5 rounded-xl bg-gradient-to-r from-indigo-50 to-amber-50 border border-indigo-200 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-800">
            Bạn cảm thấy thế nào về phiên hỗ trợ này?
          </div>
          <div className="text-[11px] text-slate-500">
            Đánh giá của bạn giúp đội ngũ phục vụ tốt hơn.
          </div>
        </div>

        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onMouseEnter={() => setHoverScore(star)}
              onMouseLeave={() => setHoverScore(0)}
              onClick={() => setSelectedScore(star)}
              className="p-0.5 transition transform hover:scale-110"
              title={`${star} sao`}
            >
              <Star
                className={`w-6 h-6 ${
                  star <= displayScore
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-slate-300'
                }`}
              />
            </button>
          ))}
          <span className="ml-2 text-xs font-medium text-amber-800 min-w-[115px]">
            {RATING_LABELS[displayScore]}
          </span>
        </div>
      </div>

      {error && <div className="text-xs text-rose-600">{error}</div>}

      <div className="flex gap-2">
        <input
          type="text"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={500}
          placeholder="Nhận xét thêm về nhân viên hỗ trợ (tùy chọn)..."
          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={submitting}
          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50 shrink-0"
        >
          {submitting ? 'Đang gửi...' : 'Gửi đánh giá'}
        </button>
      </div>
    </form>
  );
}
