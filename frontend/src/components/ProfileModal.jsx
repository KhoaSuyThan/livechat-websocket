import { useEffect, useRef, useState } from 'react';
import { Camera, Check, KeyRound, ShieldCheck, Trash2, User as UserIcon, X } from 'lucide-react';
import { authApi } from '../services/api';
import UserAvatar from './UserAvatar';

/**
 * Cat anh vuong o chinh giua va nen ve 256x256 JPEG gon nhe truoc khi upload
 */
function resizeAvatarToSquare(file, targetSize = 256) {
  return new Promise((resolve, reject) => {
    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;

        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(imgUrl);
            if (!blob) {
              reject(new Error('Không thể xử lý ảnh đại diện.'));
              return;
            }
            resolve(new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.86
        );
      } catch (err) {
        URL.revokeObjectURL(imgUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(imgUrl);
      reject(new Error('Tệp được chọn không phải hình ảnh hợp lệ.'));
    };
    img.src = imgUrl;
  });
}

/**
 * Cua so Thong tin ca nhan kieu Messenger:
 * - Xem thong tin tai khoan (@username, vai tro, ngay tham gia)
 * - Doi / Xoa Avatar (tu cat vuong 256x256, luu PostgreSQL)
 * - Sua ten hien thi & Doi mat khau
 */
export default function ProfileModal({ isOpen, onClose, user, onUserUpdated }) {
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (isOpen && user) {
      setFullName(user.fullName || '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: '', text: '' });
    }
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const handleSelectAvatar = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback({ type: '', text: '' });
    setUploadingAvatar(true);
    try {
      const processed = await resizeAvatarToSquare(file, 256);
      const updatedUser = await authApi.uploadAvatar(processed);
      onUserUpdated?.(updatedUser, null);
      setFeedback({ type: 'success', text: 'Đã cập nhật ảnh đại diện.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setFeedback({ type: '', text: '' });
    setUploadingAvatar(true);
    try {
      const updatedUser = await authApi.deleteAvatar();
      onUserUpdated?.(updatedUser, null);
      setFeedback({ type: 'success', text: 'Đã gỡ ảnh đại diện về mặc định.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!fullName.trim() || fullName.trim().length < 2) {
      setFeedback({ type: 'error', text: 'Tên hiển thị cần ít nhất 2 ký tự.' });
      return;
    }

    setFeedback({ type: '', text: '' });
    setSavingProfile(true);
    try {
      const res = await authApi.updateProfile(fullName.trim());
      onUserUpdated?.(res.user, res.token);
      setFeedback({ type: 'success', text: 'Đã cập nhật tên hiển thị.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    const strongRegex = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z\d\s]).{8,100}$/;
    if (!strongRegex.test(newPassword)) {
      setFeedback({
        type: 'error',
        text: 'Mật khẩu mới tối thiểu 8 ký tự, gồm ít nhất 1 chữ cái, 1 chữ số và 1 ký tự đặc biệt.'
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'Xác nhận mật khẩu mới không khớp.' });
      return;
    }

    setFeedback({ type: '', text: '' });
    setSavingPassword(true);
    try {
      const res = await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', text: res.message || 'Đổi mật khẩu thành công.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingPassword(false);
    }
  };

  const joinedText = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : 'Hôm nay';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <UserIcon className="w-4 h-4 text-indigo-600" />
            <h3 className="font-semibold text-sm text-slate-900">Thông tin cá nhân</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-200/70 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Khu vuc Avatar trung tam kieu Messenger */}
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <UserAvatar name={user.fullName} avatarUrl={user.avatarUrl} size="xl" />
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept="image/png,image/jpeg,image/webp,.jfif"
                onChange={handleSelectAvatar}
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white border-2 border-white shadow-md flex items-center justify-center transition disabled:opacity-50"
                title="Đổi ảnh đại diện"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-2.5 font-semibold text-base text-slate-900">{user.fullName}</div>
            <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5 flex-wrap justify-center">
              <span>{user.role === 'CUSTOMER' ? (user.phone || user.email || `@${user.username}`) : `@${user.username}`}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium">
                <ShieldCheck className="w-3 h-3" />
                {user.role === 'AGENT' ? 'Nhân viên hỗ trợ' : 'Khách hàng'}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Tham gia ngày {joinedText}</div>

            <div className="flex items-center gap-2 mt-3">
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition disabled:opacity-50"
              >
                {uploadingAvatar ? 'Đang xử lý...' : 'Tải ảnh lên'}
              </button>
              {user.avatarUrl && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={handleRemoveAvatar}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium transition disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Gỡ ảnh</span>
                </button>
              )}
            </div>
          </div>

          {feedback.text && (
            <div
              className={`px-3 py-2 rounded-xl text-xs border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Form doi ten hien thi */}
          <form onSubmit={handleSaveProfile} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">Tên hiển thị</label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50 shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingProfile ? 'Đang lưu...' : 'Lưu tên'}</span>
              </button>
            </div>
          </form>

          {/* Form doi mat khau (chi danh cho nhan vien hoac tai khoan dang nhap mat khau) */}
          {(user.role === 'AGENT' || (!user.phone && !user.email)) && (
            <form onSubmit={handleChangePassword} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                <span>Đổi mật khẩu</span>
              </div>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Mật khẩu hiện tại"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mật khẩu mới"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium disabled:opacity-50"
                >
                  {savingPassword ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
