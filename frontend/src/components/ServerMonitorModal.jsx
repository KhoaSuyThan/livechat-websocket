import { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, X, Server, Users, ArrowUpDown, ShieldAlert, Gauge } from 'lucide-react';
import { monitorApi } from '../services/api';

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Bang giam sat ket noi WebSocket thoi gian thuc tren Server (phuc vu demo/bao ve mon LTM)
 */
export default function ServerMonitorModal({ isOpen, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchMonitor = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await monitorApi.getConnections();
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    fetchMonitor();
    const timer = setInterval(fetchMonitor, 3000);
    return () => clearInterval(timer);
  }, [isOpen, fetchMonitor]);

  if (!isOpen) return null;

  const ws = data?.websocket;
  const stats = data?.stats;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-indigo-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Giám sát kết nối WebSocket Server (Live Monitor)
              </h3>
              <p className="text-[11px] text-slate-500">
                Tự động làm mới mỗi 3 giây · Theo dõi ConcurrentDictionary &amp; Heartbeat trên ASP.NET Core
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchMonitor}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          )}

          {ws && stats && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 bg-indigo-50/50">
                  <div className="flex items-center gap-1.5 text-xs text-indigo-700 font-medium">
                    <Server className="w-3.5 h-3.5" /> Socket đang mở
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">{ws.activeSocketCount}</div>
                  <div className="text-[11px] text-slate-500">User Online: {ws.onlineUserCount}</div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 bg-sky-50/50">
                  <div className="flex items-center gap-1.5 text-xs text-sky-700 font-medium">
                    <ArrowUpDown className="w-3.5 h-3.5" /> Gói tin (↓ / ↑)
                  </div>
                  <div className="text-lg font-bold text-slate-900 mt-1">
                    {ws.totalPacketsReceived} / {ws.totalPacketsSent}
                  </div>
                  <div className="text-[11px] text-slate-500">Tổng gói WebSocket</div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 bg-emerald-50/50">
                  <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
                    <Gauge className="w-3.5 h-3.5" /> Lưu lượng (↓ / ↑)
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-1.5 font-mono">
                    {formatBytes(ws.totalBytesReceived)} / {formatBytes(ws.totalBytesSent)}
                  </div>
                  <div className="text-[11px] text-slate-500">Tổng bytes nhận/gửi</div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 bg-rose-50/50">
                  <div className="flex items-center gap-1.5 text-xs text-rose-700 font-medium">
                    <ShieldAlert className="w-3.5 h-3.5" /> Chặn Rate Limit
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    {ws.totalRateLimitedPackets ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-500">Ngưỡng: 10 tin / 5s</div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 bg-amber-50/50">
                  <div className="flex items-center gap-1.5 text-xs text-amber-800 font-medium">
                    <Users className="w-3.5 h-3.5" /> Phiên (Chờ/Active/Đóng)
                  </div>
                  <div className="text-lg font-bold text-slate-900 mt-1">
                    {stats.waitingSessions} / {stats.activeSessions} / {stats.closedSessions}
                  </div>
                  <div className="text-[11px] text-slate-500">Tin nhắn DB: {stats.totalMessages}</div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Danh sách kết nối WebSocket đang hoạt động ({ws.connections.length})
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Conn ID</th>
                        <th className="px-3 py-2">Người dùng</th>
                        <th className="px-3 py-2">Vai trò</th>
                        <th className="px-3 py-2">Địa chỉ IP</th>
                        <th className="px-3 py-2">Trạng thái</th>
                        <th className="px-3 py-2">Ping (RTT)</th>
                        <th className="px-3 py-2">Lưu lượng (↓ / ↑)</th>
                        <th className="px-3 py-2">Kết nối lúc</th>
                        <th className="px-3 py-2">Heartbeat gần nhất</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ws.connections.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-3 py-4 text-center text-slate-400">
                            Không có kết nối WebSocket nào đang mở.
                          </td>
                        </tr>
                      ) : (
                        ws.connections.map((c) => (
                          <tr key={c.connectionId} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-mono text-indigo-700">{c.connectionId}</td>
                            <td className="px-3 py-2 font-medium text-slate-900">
                              {c.fullName} <span className="text-slate-400">(#{c.userId})</span>
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  c.role === 'AGENT'
                                    ? 'bg-indigo-100 text-indigo-700'
                                    : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {c.role}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-600">{c.remoteIp}</td>
                            <td className="px-3 py-2 text-emerald-700 font-medium">{c.state}</td>
                            <td className="px-3 py-2 font-mono text-slate-700">
                              {typeof c.lastRttMs === 'number' ? `${c.lastRttMs} ms` : '—'}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-600">
                              {formatBytes(c.bytesReceived)} / {formatBytes(c.bytesSent)}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {new Date(c.connectedAtUtc).toLocaleTimeString('vi-VN')}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {new Date(c.lastHeartbeatUtc).toLocaleTimeString('vi-VN')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
