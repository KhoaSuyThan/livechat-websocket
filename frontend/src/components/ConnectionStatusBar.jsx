import { useEffect, useRef, useState } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  Terminal,
  LogOut,
  Activity,
  Volume2,
  VolumeX,
  MoreVertical,
  Menu
} from 'lucide-react';
import { getDepartmentInfo } from '../utils/departments';
import UserAvatar from './UserAvatar';
import NotificationBell from './NotificationBell';

/**
 * Thanh trang thai he thong & ket noi WebSocket (gon 1 dong tren mobile voi menu mo rong)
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
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [menuOpen]);

  const statusBadge = {
    CONNECTED: {
      label: 'WebSocket: Đã kết nối',
      shortLabel: 'Online',
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      Icon: Wifi
    },
    CONNECTING: {
      label: 'WebSocket: Đang kết nối...',
      shortLabel: 'Đang nối',
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      Icon: RefreshCw
    },
    RECONNECTING: {
      label: `Mất kết nối — Thử lại (lần ${wsMeta?.reconnectAttempts || 1})...`,
      shortLabel: `Thử lại #${wsMeta?.reconnectAttempts || 1}`,
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      Icon: RefreshCw
    },
    SIMULATED_OFFLINE: {
      label: 'Đang giả lập mất mạng',
      shortLabel: 'Mất mạng',
      cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      Icon: WifiOff
    },
    DISCONNECTED: {
      label: 'Đã ngắt kết nối',
      shortLabel: 'Offline',
      cls: 'bg-slate-800 text-slate-300 border-slate-700',
      Icon: WifiOff
    }
  }[wsStatus] || {
    label: wsStatus,
    shortLabel: wsStatus,
    cls: 'bg-slate-800 text-slate-300 border-slate-700',
    Icon: WifiOff
  };

  const StatusIcon = statusBadge.Icon;
  const contactSubtitle = user.role === 'CUSTOMER'
    ? (user.phone || user.email || `@${user.username}`)
    : `@${user.username}`;

  return (
    <header className="bg-slate-900 text-slate-100 border-b border-slate-800 px-2.5 sm:px-4 py-2 flex items-center justify-between gap-2 shadow-sm z-30 shrink-0">
      <div className="flex items-center gap-1.5 min-w-0">
        {onOpenSidebar && (
          <button
            type="button"
            onClick={onOpenSidebar}
            className="md:hidden p-1.5 -ml-1 rounded-lg text-slate-200 hover:bg-slate-800 transition shrink-0"
            title="Mở danh sách phiên chat"
            aria-label="Mở danh sách phiên chat"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-2 px-1.5 py-1 sm:-ml-1.5 rounded-xl hover:bg-slate-800 transition text-left group min-w-0"
          title="Mở thông tin cá nhân & đổi Avatar"
        >
          <UserAvatar
            name={user.fullName}
            avatarUrl={user.avatarUrl}
            size="sm"
            isOnline={wsStatus === 'CONNECTED'}
          />
          <div className="min-w-0">
            <div className="font-semibold text-white text-xs sm:text-sm leading-tight flex items-center gap-1.5">
              <span className="truncate max-w-[130px] sm:max-w-[220px]">{user.fullName}</span>
              <span className="hidden sm:inline text-[11px] font-medium px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/20 shrink-0">
                {user.role === 'AGENT' ? 'Nhân viên' : 'Khách hàng'}
              </span>
              {user.role === 'AGENT' && user.department && getDepartmentInfo(user.department) && (
                <span
                  className={`hidden md:inline text-[11px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                    getDepartmentInfo(user.department).badgeCls
                  }`}
                >
                  {getDepartmentInfo(user.department).shortLabel} · {getDepartmentInfo(user.department).label}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 group-hover:text-indigo-300 transition truncate">
              {contactSubtitle}
              <span className="hidden sm:inline"> · Bấm để sửa hồ sơ &amp; Avatar</span>
            </div>
          </div>
        </button>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div
          className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-full border text-[11px] sm:text-xs font-medium ${statusBadge.cls}`}
          title={statusBadge.label}
        >
          <StatusIcon className={`w-3.5 h-3.5 shrink-0 ${wsStatus === 'RECONNECTING' || wsStatus === 'CONNECTING' ? 'animate-spin' : ''}`} />
          <span className="sm:hidden">{statusBadge.shortLabel}</span>
          <span className="hidden sm:inline">{statusBadge.label}</span>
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
            <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold">
              {wsMeta.outboxCount}
            </span>
          )}
        </div>

        {/* Nut Chuong thong bao cho Nhan vien luon hien tren ca mobile */}
        {user.role === 'AGENT' && (
          <NotificationBell
            notifications={notifications}
            unreadCount={unreadNotificationCount}
            onSelectNotification={onSelectNotification}
            onMarkAllRead={onMarkAllNotificationsRead}
          />
        )}

        {/* Thanh nut day du tren Desktop (md+) */}
        <div className="hidden md:flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSimulateOffline}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              simulatedOffline
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-500/30'
            }`}
          >
            {simulatedOffline ? 'Kết nối lại mạng' : 'Giả lập rớt mạng'}
          </button>

          {user.role === 'AGENT' && onOpenMonitor && (
            <button
              type="button"
              onClick={onOpenMonitor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 transition"
              title="Giám sát kết nối WebSocket Server (Live Monitor)"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Giám sát Server</span>
            </button>
          )}

          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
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
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              showLogs
                ? 'bg-indigo-600 text-white border-indigo-500'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
            title="Mở nhật ký gói tin WebSocket (Packet Log)"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Log gói tin</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700 transition"
            title="Đăng xuất"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Thoát</span>
          </button>
        </div>

        {/* Menu gon tren Mobile (< md) */}
        <div className="relative md:hidden" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
            title="Tùy chọn"
            aria-label="Mở menu tùy chọn"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-52 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl py-1.5 z-50 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleSimulateOffline();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 hover:bg-slate-800 text-slate-200"
              >
                <WifiOff className={`w-4 h-4 ${simulatedOffline ? 'text-emerald-400' : 'text-rose-400'}`} />
                <span>{simulatedOffline ? 'Kết nối lại mạng' : 'Giả lập rớt mạng'}</span>
              </button>

              {user.role === 'AGENT' && onOpenMonitor && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenMonitor();
                  }}
                  className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 hover:bg-slate-800 text-slate-200"
                >
                  <Activity className="w-4 h-4 text-indigo-400" />
                  <span>Giám sát Server</span>
                </button>
              )}

              {onToggleSound && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleSound();
                    setMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 hover:bg-slate-800 text-slate-200"
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-indigo-400" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-500" />
                  )}
                  <span>{soundEnabled ? 'Tắt âm báo' : 'Bật âm báo'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleLogs();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 hover:bg-slate-800 text-slate-200"
              >
                <Terminal className="w-4 h-4 text-sky-400" />
                <span>{showLogs ? 'Ẩn Log gói tin' : 'Xem Log gói tin'}</span>
              </button>

              <div className="my-1 border-t border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onLogout();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 hover:bg-rose-950/50 text-rose-300"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
