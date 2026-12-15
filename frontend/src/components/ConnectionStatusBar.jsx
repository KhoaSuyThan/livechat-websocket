import { useState } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  Terminal,
  LogOut,
  Activity,
  Volume2,
  VolumeX,
  Palette
} from 'lucide-react';
import { CHAT_THEMES, CHAT_WALLPAPERS } from '../utils/theme';
import { getDepartmentInfo } from '../utils/departments';
import UserAvatar from './UserAvatar';
import NotificationBell from './NotificationBell';

/**
 * Thanh trang thai ket noi WebSocket, nut mo Thong tin ca nhan, Chu de/Anh nen, Am bao va Nhat ky goi tin
 */
export default function ConnectionStatusBar({
  user,
  wsStatus,
  wsMeta,
  simulatedOffline,
  onToggleSimulateOffline,
  soundEnabled = true,
  onToggleSound,
  chatThemeId = 'indigo',
  onChangeTheme,
  wallpaperId = 'cloud_pastel',
  onChangeWallpaper,
  onOpenProfile,
  showLogs,
  onToggleLogs,
  onOpenMonitor,
  notifications = [],
  unreadNotificationCount = 0,
  onSelectNotification,
  onMarkAllNotificationsRead,
  onLogout
}) {
  const [showThemeMenu, setShowThemeMenu] = useState(false);

  const statusBadge = {
    CONNECTED: {
      label: 'WebSocket: Đã kết nối',
      cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      Icon: Wifi
    },
    CONNECTING: {
      label: 'WebSocket: Đang kết nối...',
      cls: 'bg-amber-100 text-amber-800 border-amber-200',
      Icon: RefreshCw
    },
    RECONNECTING: {
      label: `Mất kết nối — Đang thử lại (lần ${wsMeta?.reconnectAttempts || 1})...`,
      cls: 'bg-amber-100 text-amber-800 border-amber-200',
      Icon: RefreshCw
    },
    SIMULATED_OFFLINE: {
      label: 'Đang giả lập mất mạng (Offline)',
      cls: 'bg-rose-100 text-rose-800 border-rose-200',
      Icon: WifiOff
    },
    DISCONNECTED: {
      label: 'Đã ngắt kết nối',
      cls: 'bg-slate-100 text-slate-700 border-slate-200',
      Icon: WifiOff
    }
  }[wsStatus] || {
    label: wsStatus,
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: WifiOff
  };

  const StatusIcon = statusBadge.Icon;

  return (
    <header className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-3">
      <button
        type="button"
        onClick={onOpenProfile}
        className="flex items-center gap-2.5 px-2 py-1 -ml-2 rounded-xl hover:bg-slate-100 transition text-left group"
        title="Mở thông tin cá nhân & đổi Avatar"
      >
        <UserAvatar
          name={user.fullName}
          avatarUrl={user.avatarUrl}
          size="md"
          isOnline={wsStatus === 'CONNECTED'}
        />
        <div>
          <div className="font-semibold text-slate-900 text-sm leading-tight flex items-center gap-1.5 flex-wrap">
            <span>{user.fullName}</span>
            <span className="text-[11px] font-normal px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
              {user.role === 'AGENT' ? 'Nhân viên' : 'Khách hàng'}
            </span>
            {user.role === 'AGENT' && user.department && getDepartmentInfo(user.department) && (
              <span
                className={`text-[11px] font-semibold px-1.5 py-0.5 rounded border ${
                  getDepartmentInfo(user.department).badgeCls
                }`}
              >
                {getDepartmentInfo(user.department).shortLabel} · {getDepartmentInfo(user.department).label}
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 group-hover:text-indigo-600 transition">
            @{user.username} · Bấm để sửa hồ sơ & Avatar
          </div>
        </div>
      </button>

      <div className="flex flex-wrap items-center gap-2">
        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${statusBadge.cls}`}>
          <StatusIcon className={`w-3.5 h-3.5 ${wsStatus === 'RECONNECTING' || wsStatus === 'CONNECTING' ? 'animate-spin' : ''}`} />
          <span>{statusBadge.label}</span>
          {wsMeta?.outboxCount > 0 && (
            <span className="ml-1 px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[10px]">
              Outbox: {wsMeta.outboxCount}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleSimulateOffline}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
            simulatedOffline
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
              : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
          }`}
        >
          {simulatedOffline ? 'Kết nối lại mạng' : 'Giả lập rớt mạng'}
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Giám sát Server</span>
          </button>
        )}

        {(onChangeTheme || onChangeWallpaper) && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowThemeMenu((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition"
              title="Đổi màu tin nhắn & ảnh nền khung chat"
            >
              <Palette className="w-3.5 h-3.5 text-indigo-600" />
              <span className="hidden md:inline">Chủ đề & Nền</span>
            </button>

            {showThemeMenu && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-xl border border-slate-200 p-3 z-40 space-y-3">
                {onChangeTheme && (
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                      Màu tin nhắn
                    </div>
                    <div className="space-y-1">
                      {Object.values(CHAT_THEMES).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onChangeTheme(t.id)}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-left transition ${
                            chatThemeId === t.id
                              ? 'bg-indigo-50 text-indigo-700 font-semibold'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${t.swatch}`} />
                          <span className="truncate">{t.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onChangeWallpaper && (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                      Ảnh nền khung chat
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {Object.values(CHAT_WALLPAPERS).map((wp) => (
                        <button
                          key={wp.id}
                          type="button"
                          onClick={() => onChangeWallpaper(wp.id)}
                          className={`flex items-center gap-1.5 p-1.5 rounded-lg border text-[11px] text-left transition ${
                            wallpaperId === wp.id
                              ? 'border-indigo-500 bg-indigo-50/70 text-indigo-800 font-semibold'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className="w-5 h-5 rounded border border-slate-200 shrink-0"
                            style={wp.swatchStyle}
                          />
                          <span className="truncate">{wp.label.replace(' (Mặc định)', '')}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {onToggleSound && (
          <button
            type="button"
            onClick={onToggleSound}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition"
            title={soundEnabled ? 'Đang bật âm thanh thông báo' : 'Đang tắt âm thanh thông báo'}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span className="hidden md:inline">{soundEnabled ? 'Âm báo' : 'Tắt tiếng'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleLogs}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
            showLogs
              ? 'bg-slate-800 text-white border-slate-800'
              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>Log gói tin</span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 border border-slate-200"
          title="Đăng xuất"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Thoát</span>
        </button>
      </div>
    </header>
  );
}
