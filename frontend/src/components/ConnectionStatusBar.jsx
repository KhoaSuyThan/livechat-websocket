import {
  Wifi,
  WifiOff,
  RefreshCw,
  Terminal,
  LogOut,
  Activity,
  Volume2,
  VolumeX,
  Menu
} from 'lucide-react';
import { getDepartmentInfo } from '../utils/departments';
import UserAvatar from './UserAvatar';
import NotificationBell from './NotificationBell';

/**
 * Thanh trang thai he thong & ket noi WebSocket (tong toi slate-900 tao phan tang ro rang voi khu vuc chat)
 */
export default function ConnectionStatusBar({
  user,
  wsStatus,
  wsMeta,
  simulatedOffline,
  onToggleSimulateOffline,
  soundEnabled = true,
  onToggleSound,
  onOpenProfile,
  showLogs,
  onToggleLogs,
  onOpenMonitor,
  notifications = [],
  unreadNotificationCount = 0,
  onSelectNotification,
  onMarkAllNotificationsRead,
  onOpenSidebar,
  onLogout
}) {
  const statusBadge = {
    CONNECTED: {
      label: 'WebSocket: Đã kết nối',
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      Icon: Wifi
    },
    CONNECTING: {
      label: 'WebSocket: Đang kết nối...',
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      Icon: RefreshCw
    },
    RECONNECTING: {
      label: `Mất kết nối — Thử lại (lần ${wsMeta?.reconnectAttempts || 1})...`,
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      Icon: RefreshCw
    },
    SIMULATED_OFFLINE: {
      label: 'Đang giả lập mất mạng',
      cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      Icon: WifiOff
    },
    DISCONNECTED: {
      label: 'Đã ngắt kết nối',
      cls: 'bg-slate-800 text-slate-300 border-slate-700',
      Icon: WifiOff
    }
  }[wsStatus] || {
    label: wsStatus,
    cls: 'bg-slate-800 text-slate-300 border-slate-700',
    Icon: WifiOff
  };

  const StatusIcon = statusBadge.Icon;

  return (
    <header className="bg-slate-900 text-slate-100 border-b border-slate-800 px-2.5 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shadow-sm z-20 shrink-0">
      <div className="flex items-center gap-1.5 min-w-0">
        {onOpenSidebar && (
          <button
            type="button"
            onClick={onOpenSidebar}
            className="md:hidden p-2 -ml-1 rounded-lg text-slate-200 hover:bg-slate-800 transition shrink-0"
            title="Mở danh sách phiên chat"
            aria-label="Mở danh sách phiên chat"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-2 sm:gap-2.5 px-1.5 sm:px-2 py-1 sm:-ml-2 rounded-xl hover:bg-slate-800 transition text-left group min-w-0"
          title="Mở thông tin cá nhân & đổi Avatar"
        >
          <UserAvatar
            name={user.fullName}
            avatarUrl={user.avatarUrl}
            size="md"
            isOnline={wsStatus === 'CONNECTED'}
          />
          <div className="min-w-0">
            <div className="font-semibold text-white text-xs sm:text-sm leading-tight flex items-center gap-1.5 flex-wrap">
              <span className="truncate max-w-[130px] sm:max-w-none">{user.fullName}</span>
              <span className="hidden sm:inline-block text-[11px] font-medium px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/20">
                {user.role === 'AGENT' ? 'Nhân viên' : 'Khách hàng'}
              </span>
              {user.role === 'AGENT' && user.department && getDepartmentInfo(user.department) && (
                <span
                  className={`text-[10px] sm:text-[11px] font-semibold px-1.5 py-0.5 rounded border ${
                    getDepartmentInfo(user.department).badgeCls
                  }`}
                >
                  {getDepartmentInfo(user.department).shortLabel}
                  <span className="hidden md:inline"> · {getDepartmentInfo(user.department).label}</span>
                </span>
              )}
            </div>
            <div className="hidden sm:block text-[11px] text-slate-400 group-hover:text-indigo-300 transition">
              @{user.username} · Bấm để sửa hồ sơ &amp; Avatar
            </div>
          </div>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <div className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-full border text-[11px] sm:text-xs font-medium ${statusBadge.cls}`}>
          <StatusIcon className={`w-3.5 h-3.5 shrink-0 ${wsStatus === 'RECONNECTING' || wsStatus === 'CONNECTING' ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{statusBadge.label}</span>
          <span className="sm:hidden">
            {wsStatus === 'CONNECTED'
              ? 'Online'
              : wsStatus === 'SIMULATED_OFFLINE'
              ? 'Rớt mạng'
              : wsStatus === 'RECONNECTING'
              ? 'Nối lại...'
              : 'Offline'}
          </span>
          {wsStatus === 'CONNECTED' && typeof wsMeta?.rttMs === 'number' && (
            <span
              className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-semibold ${
                wsMeta.rttMs < 100
                  ? 'bg-emerald-500/25 text-emerald-200'
                  : wsMeta.rttMs < 300
                  ? 'bg-amber-500/25 text-amber-200'
                  : 'bg-rose-500/25 text-rose-200'
              }`}
              title="Độ trễ khứ hồi (Round-Trip Time) đo bằng gói PING/PONG"
            >
              {wsMeta.rttMs}ms
            </span>
          )}
          {wsMeta?.outboxCount > 0 && (
            <span className="ml-1 px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold">
              Outbox: {wsMeta.outboxCount}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleSimulateOffline}
          className={`inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
            simulatedOffline
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
              : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-500/30'
          }`}
          title={simulatedOffline ? 'Kết nối lại mạng' : 'Giả lập rớt mạng'}
        >
          {simulatedOffline ? <Wifi className="w-3.5 h-3.5 sm:hidden" /> : <WifiOff className="w-3.5 h-3.5 sm:hidden" />}
          <span className="hidden sm:inline">{simulatedOffline ? 'Kết nối lại mạng' : 'Giả lập rớt mạng'}</span>
        </button>

        {user.role === 'AGENT' && (
          <NotificationBell
            notifications={notifications}
            unreadCount={unreadNotificationCount}
            onSelectNotification={onSelectNotification}
            onMarkAllRead={onMarkAllNotificationsRead}
          />
        )}

        {user.role === 'AGENT' && onOpenMonitor && (
          <button
            type="button"
            onClick={onOpenMonitor}
            className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 transition"
            title="Giám sát kết nối WebSocket Server (Live Monitor)"
          >
            <Activity className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Giám sát Server</span>
          </button>
        )}

        {onToggleSound && (
          <button
            type="button"
            onClick={onToggleSound}
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
              soundEnabled
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                : 'bg-slate-800/60 text-slate-500 border-slate-800'
            }`}
            title={soundEnabled ? 'Đang bật âm thanh thông báo (bấm để tắt)' : 'Đang tắt âm thanh thông báo (bấm để bật)'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-indigo-400" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden lg:inline">Âm báo</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleLogs}
          className={`inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
            showLogs
              ? 'bg-indigo-600 text-white border-indigo-500'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
          }`}
          title="Mở nhật ký gói tin WebSocket (Packet Log)"
        >
          <Terminal className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Log gói tin</span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700 transition"
          title="Đăng xuất"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Thoát</span>
        </button>
      </div>
    </header>
  );
}
