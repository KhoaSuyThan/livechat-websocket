import { useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { attachmentsApi } from '../services/api';

/**
 * Modal xem anh phong to (Lightbox) kem nut tai xuong
 */
export default function ImageLightbox({ image, onClose }) {
  useEffect(() => {
    if (!image) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [image, onClose]);

  if (!image) return null;

  const viewUrl = attachmentsApi.getAuthorizedUrl(image.url, false);
  const downloadUrl = attachmentsApi.getAuthorizedUrl(image.url, true);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl flex items-center justify-between text-white mb-3"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-sm font-medium truncate pr-4">{image.fileName || 'Hình ảnh'}</span>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={downloadUrl}
            download={image.fileName}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium transition"
          >
            <Download className="w-4 h-4" />
            <span>Tải xuống</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition"
            title="Đóng (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <img
        src={viewUrl}
        alt={image.fileName}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[82vh] max-w-full rounded-xl shadow-2xl object-contain bg-slate-900"
      />
    </div>
  );
}
