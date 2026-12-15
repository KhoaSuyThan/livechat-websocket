import { useState } from 'react';
import { MessageSquare, UserCheck, Shield } from 'lucide-react';
import { authApi } from '../services/api';
import { DEPARTMENTS } from '../utils/departments';

export default function LoginPage({ onLoginSuccess }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('CUSTOMER');
  const [department, setDepartment] = useState('DEV');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data =
        mode === 'login'
          ? await authApi.login(username, password)
          : await authApi.register(
              username,
              password,
              fullName,
              role,
              role === 'AGENT' ? department : null
            );

      onLoginSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (u, p) => {
    setMode('login');
    setUsername(u);
    setPassword(p);
    setError('');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">App Support Center</h1>
            <p className="text-xs text-slate-500">Hỗ trợ khách hàng App (Dev · BA · PM) — WebSocket thuần</p>
          </div>
        </div>

        <div className="flex rounded-lg bg-slate-100 p-1 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`flex-1 py-1.5 text-sm font-medium rounded-md transition ${
              mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`flex-1 py-1.5 text-sm font-medium rounded-md transition ${
              mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Đăng ký tài khoản
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn An"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vai trò</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRole('CUSTOMER')}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-medium ${
                      role === 'CUSTOMER'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <UserCheck className="w-4 h-4" /> Khách hàng
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('AGENT')}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-medium ${
                      role === 'AGENT'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Shield className="w-4 h-4" /> Nhân viên
                  </button>
                </div>
              </div>
              {role === 'AGENT' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Bộ phận chuyên môn</label>
                  <div className="grid grid-cols-3 gap-2">
                    {DEPARTMENTS.map((d) => (
                      <button
                        key={d.code}
                        type="button"
                        onClick={() => setDepartment(d.code)}
                        className={`py-2 px-2 rounded-lg border text-xs font-medium transition ${
                          department === d.code
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {d.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tên đăng nhập</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="username"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mật khẩu</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition disabled:opacity-50"
          >
            {loading ? 'Đang xử lý...' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-200">
          <p className="text-xs text-slate-500 mb-2 font-medium">Điền nhanh tài khoản mẫu (Mật khẩu: 123456):</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => quickFill('customer1', '123456')}
              className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-xs text-slate-700"
            >
              Khách hàng (customer1)
            </button>
            <button
              type="button"
              onClick={() => quickFill('dev1', '123456')}
              className="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-xs text-rose-700 font-medium"
            >
              Dev - Báo lỗi (dev1)
            </button>
            <button
              type="button"
              onClick={() => quickFill('ba1', '123456')}
              className="px-2.5 py-1 rounded bg-sky-50 hover:bg-sky-100 text-xs text-sky-700 font-medium"
            >
              BA - Tính năng (ba1)
            </button>
            <button
              type="button"
              onClick={() => quickFill('pm1', '123456')}
              className="px-2.5 py-1 rounded bg-amber-50 hover:bg-amber-100 text-xs text-amber-800 font-medium"
            >
              PM - Tiến độ (pm1)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
