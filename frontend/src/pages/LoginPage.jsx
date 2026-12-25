import { useState } from 'react';
import { MessageSquare, Eye, EyeOff, Phone, User } from 'lucide-react';
import { authApi } from '../services/api';

const DEFAULT_DEMO_PASSWORD = '12345678@Khoa';
const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE_REGEX = /^\d{9,15}$/;

const FIXED_STAFF_ACCOUNTS = [
  { username: 'pm1', label: 'PM', cls: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200' },
  { username: 'ba1', label: 'BA', cls: 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200' },
  { username: 'dev1', label: 'Dev1', cls: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200' },
  { username: 'dev2', label: 'Dev2', cls: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200' },
  { username: 'dev3', label: 'Dev3', cls: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200' },
  { username: 'qa1', label: 'QA1', cls: 'bg-violet-50 hover:bg-violet-100 text-violet-700 border-violet-200' },
  { username: 'qa2', label: 'QA2', cls: 'bg-violet-50 hover:bg-violet-100 text-violet-700 border-violet-200' }
];

function normalizePhoneInput(raw) {
  let cleaned = raw.replace(/[\s.\-()]/g, '');
  if (cleaned.startsWith('+84')) cleaned = `0${cleaned.slice(3)}`;
  else if (cleaned.startsWith('84') && cleaned.length === 11) cleaned = `0${cleaned.slice(2)}`;
  return cleaned;
}

export default function LoginPage({ onLoginSuccess }) {
  const [roleTab, setRoleTab] = useState('customer');

  // Form Khach hang (khong can mat khau: SDT/Gmail + Ten/Biet danh)
  const [contact, setContact] = useState('');
  const [displayName, setDisplayName] = useState('');

  // Form Nhan vien (tai khoan + mat khau)
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCustomerSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const rawContact = contact.trim();
    const trimmedName = displayName.trim();

    if (!rawContact) {
      setError('Vui lòng nhập số điện thoại hoặc địa chỉ Gmail/Email.');
      return;
    }

    const isEmail = rawContact.includes('@');
    if (isEmail) {
      if (!EMAIL_REGEX.test(rawContact)) {
        setError('Địa chỉ Gmail/Email không hợp lệ.');
        return;
      }
    } else if (!PHONE_REGEX.test(normalizePhoneInput(rawContact))) {
      setError('Vui lòng nhập số điện thoại (9–15 chữ số) hoặc địa chỉ Gmail/Email hợp lệ.');
      return;
    }

    if (trimmedName && (trimmedName.length < 2 || trimmedName.length > 100)) {
      setError('Tên hoặc biệt danh phải từ 2 đến 100 ký tự.');
      return;
    }

    setLoading(true);
    try {
      const data = await authApi.customerEnter(rawContact, trimmedName);
      onLoginSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleStaffSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await authApi.login(username, password);
      onLoginSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const quickFillCustomer = (c, name) => {
    setRoleTab('customer');
    setContact(c);
    setDisplayName(name);
    setError('');
  };

  const quickFillStaff = (u, p) => {
    setRoleTab('staff');
    setUsername(u);
    setPassword(p);
    setError('');
  };

  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-indigo-50 via-white to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 p-5 sm:p-8">
        <div className="flex items-center gap-3 mb-5">
          <div className="h-11 w-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">IT Outsource Support</h1>
            <p className="text-xs text-slate-500">Cổng hỗ trợ khách hàng (PM · BA · Dev · QA) — WebSocket</p>
          </div>
        </div>

        <div className="flex rounded-lg bg-slate-100 p-1 mb-5">
          <button
            type="button"
            onClick={() => {
              setRoleTab('customer');
              setError('');
            }}
            className={`flex-1 py-2 text-sm font-medium rounded-md transition ${
              roleTab === 'customer' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Khách hàng
          </button>
          <button
            type="button"
            onClick={() => {
              setRoleTab('staff');
              setError('');
            }}
            className={`flex-1 py-2 text-sm font-medium rounded-md transition ${
              roleTab === 'staff' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Nhân viên
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}

        {roleTab === 'customer' ? (
          <form onSubmit={handleCustomerSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Số điện thoại hoặc Gmail
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="0901234567 hoặc ten@gmail.com"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Không cần mật khẩu. Dùng lại SĐT/Gmail cũ để khôi phục lịch sử chat và dự án.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tên hoặc biệt danh của bạn
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={100}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ví dụ: Anh Tùng, Minh Anh..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition disabled:opacity-50"
            >
              {loading ? 'Đang kết nối...' : 'Vào trò chuyện ngay'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleStaffSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tên đăng nhập nhân viên</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={30}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="pm1, ba1, dev1, qa1..."
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mật khẩu</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  maxLength={100}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-3 pr-10 py-2.5 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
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

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition disabled:opacity-50"
            >
              {loading ? 'Đang đăng nhập...' : 'Đăng nhập Nhân viên'}
            </button>
          </form>
        )}

        <div className="mt-6 pt-4 border-t border-slate-200 space-y-2.5">
          {roleTab === 'customer' ? (
            <div>
              <p className="text-xs text-slate-500 mb-1.5 font-medium">Khách hàng mẫu (bấm để điền nhanh):</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => quickFillCustomer('0901234567', 'Khách hàng Thanh Tùng')}
                  className="px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 border border-slate-200 transition"
                  title="SĐT 0901234567 — Có sẵn 2 dự án cố định"
                >
                  Khách 1 · 0901234567 (2 projects)
                </button>
                <button
                  type="button"
                  onClick={() => quickFillCustomer('minhanh@gmail.com', 'Khách hàng Minh Anh')}
                  className="px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 border border-slate-200 transition"
                  title="Email minhanh@gmail.com — Chưa có dự án nào"
                >
                  Khách 2 · minhanh@gmail.com
                </button>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-xs text-slate-500 mb-1.5 font-medium">
                Đội ngũ nhân viên cố định (MK: <span className="font-mono text-slate-700">{DEFAULT_DEMO_PASSWORD}</span>):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {FIXED_STAFF_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => quickFillStaff(acc.username, DEFAULT_DEMO_PASSWORD)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition ${acc.cls}`}
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="pt-3 border-t border-slate-100 text-[11px] text-slate-400 text-center leading-relaxed">
            Website phục vụ đồ án môn <strong>Lập trình mạng máy tính (LTMMT)</strong>. Dữ liệu và tài khoản mẫu chỉ dùng cho mục đích học tập &amp; demo.
          </p>
        </div>
      </div>
    </div>
  );
}
