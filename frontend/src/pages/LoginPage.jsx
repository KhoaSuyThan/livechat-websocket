import { useState } from 'react';
import { MessageSquare, Eye, EyeOff } from 'lucide-react';
import { authApi } from '../services/api';

const DEFAULT_DEMO_PASSWORD = '12345678@Khoa';
const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,30}$/;
const STRONG_PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z\d\s]).{8,100}$/;

const FIXED_STAFF_ACCOUNTS = [
  { username: 'pm1', label: 'PM', cls: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200' },
  { username: 'ba1', label: 'BA', cls: 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200' },
  { username: 'dev1', label: 'Dev1', cls: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200' },
  { username: 'dev2', label: 'Dev2', cls: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200' },
  { username: 'dev3', label: 'Dev3', cls: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200' },
  { username: 'qa1', label: 'QA1', cls: 'bg-violet-50 hover:bg-violet-100 text-violet-700 border-violet-200' },
  { username: 'qa2', label: 'QA2', cls: 'bg-violet-50 hover:bg-violet-100 text-violet-700 border-violet-200' }
];

export default function LoginPage({ onLoginSuccess }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (mode === 'register') {
      const trimmedName = fullName.trim();
      const trimmedUser = username.trim();
      if (trimmedName.length < 2 || trimmedName.length > 100) {
        setError('Họ và tên phải từ 2 đến 100 ký tự.');
        return;
      }
      if (!USERNAME_REGEX.test(trimmedUser)) {
        setError('Tên đăng nhập gồm 3–30 ký tự không dấu (chữ, số, ".", "_", "-"), không chứa khoảng trắng.');
        return;
      }
      if (!STRONG_PASSWORD_REGEX.test(password)) {
        setError('Mật khẩu phải tối thiểu 8 ký tự, gồm ít nhất 1 chữ cái, 1 chữ số và 1 ký tự đặc biệt.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Mật khẩu nhập lại không khớp.');
        return;
      }
    }

    setLoading(true);
    try {
      // Chi cho phep khach hang tu dang ky; doi ngu 7 nhan vien duoc cap co dinh
      const data =
        mode === 'login'
          ? await authApi.login(username, password)
          : await authApi.register(username, password, fullName, 'CUSTOMER', null);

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
            <h1 className="text-xl font-bold text-slate-900">IT Outsource Support</h1>
            <p className="text-xs text-slate-500">Cổng hỗ trợ khách hàng (PM · BA · Dev · QA) — WebSocket</p>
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
            Đăng ký Khách hàng
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên khách hàng</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ví dụ: Nguyễn Văn An"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tên đăng nhập</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={30}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="username (không dấu, 3-30 ký tự)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mật khẩu</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={mode === 'register' ? 8 : 1}
                maxLength={100}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Tối thiểu 8 ký tự (chữ, số, ký tự đặc biệt)' : '••••••••'}
                className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nhập lại mật khẩu</label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  title={showConfirmPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-label={showConfirmPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition disabled:opacity-50"
          >
            {loading ? 'Đang xử lý...' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản Khách hàng'}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-200 space-y-2.5">
          <div>
            <p className="text-xs text-slate-500 mb-1.5 font-medium">
              Khách hàng mẫu (Mật khẩu: <span className="font-mono text-slate-700">{DEFAULT_DEMO_PASSWORD}</span>):
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => quickFill('customer1', DEFAULT_DEMO_PASSWORD)}
                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 border border-slate-200 transition"
                title="Có sẵn 2 dự án cố định"
              >
                Khách 1 (2 projects)
              </button>
              <button
                type="button"
                onClick={() => quickFill('customer2', DEFAULT_DEMO_PASSWORD)}
                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 border border-slate-200 transition"
                title="Chưa có dự án nào"
              >
                Khách 2 (mới)
              </button>
            </div>
          </div>

          <div>
            <p className="text-xs text-slate-500 mb-1.5 font-medium">
              Đội ngũ nhân viên cố định (1 PM · 1 BA · 3 Dev · 2 QA):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {FIXED_STAFF_ACCOUNTS.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  onClick={() => quickFill(acc.username, DEFAULT_DEMO_PASSWORD)}
                  className={`px-2 py-1 rounded-md text-xs font-medium border transition ${acc.cls}`}
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>

          <p className="pt-3 border-t border-slate-100 text-[11px] text-slate-400 text-center leading-relaxed">
            Website phục vụ đồ án môn <strong>Lập trình mạng máy tính (LTMMT)</strong>. Dữ liệu và tài khoản mẫu chỉ dùng cho mục đích học tập &amp; demo.
          </p>
        </div>
      </div>
    </div>
  );
}
