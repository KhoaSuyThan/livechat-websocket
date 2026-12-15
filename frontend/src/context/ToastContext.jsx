import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';

const ToastContext = createContext({
  showToast: () => {},
  dismissToast: () => {}
});

const MAX_TOASTS = 4;
const DEFAULT_DURATION = 3200;

const VARIANT_STYLES = {
  success: {
    container: 'bg-white border-emerald-200 text-slate-800',
    accent: 'bg-emerald-500',
    icon: CheckCircle2,
    iconCls: 'text-emerald-600'
  },
  info: {
    container: 'bg-white border-indigo-200 text-slate-800',
    accent: 'bg-indigo-500',
    icon: Info,
    iconCls: 'text-indigo-600'
  },
  warning: {
    container: 'bg-white border-amber-200 text-slate-800',
    accent: 'bg-amber-500',
    icon: AlertTriangle,
    iconCls: 'text-amber-600'
  },
  error: {
    container: 'bg-white border-rose-200 text-slate-800',
    accent: 'bg-rose-500',
    icon: XCircle,
    iconCls: 'text-rose-600'
  }
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef({});

  const dismissToast = useCallback((id) => {
    if (timersRef.current[id]) {
      clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = 'info', duration = DEFAULT_DURATION) => {
      if (!message) return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setToasts((prev) => {
        const next = [...prev, { id, message, type }];
        if (next.length > MAX_TOASTS) {
          const removed = next.shift();
          if (removed && timersRef.current[removed.id]) {
            clearTimeout(timersRef.current[removed.id]);
            delete timersRef.current[removed.id];
          }
        }
        return next;
      });

      if (duration > 0) {
        timersRef.current[id] = setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
    },
    [dismissToast]
  );

  useEffect(() => {
    return () => {
      Object.values(timersRef.current).forEach(clearTimeout);
      timersRef.current = {};
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}

      {/* Khung hien thi Toast thong bao noi goc tren ben phai */}
      <div
        aria-live="polite"
        className="fixed top-16 right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.type] || VARIANT_STYLES.info;
          const Icon = style.icon;

          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto relative overflow-hidden flex items-start gap-2.5 pl-3.5 pr-2.5 py-2.5 rounded-xl border shadow-lg backdrop-blur-sm toast-slide-in ${style.container}`}
            >
              <span className={`absolute left-0 top-0 bottom-0 w-1 ${style.accent}`} />
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.iconCls}`} />
              <span className="text-xs font-medium leading-relaxed flex-1 break-words">
                {toast.message}
              </span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0 transition"
                title="Đóng thông báo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
