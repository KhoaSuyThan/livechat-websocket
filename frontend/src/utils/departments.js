export const DEPARTMENTS = [
  {
    code: 'DEV',
    shortLabel: 'Dev',
    label: 'Kỹ thuật / Fix Bug',
    title: 'Báo lỗi & Sự cố App',
    description: 'Lỗi crash, không đăng nhập được, sai hiển thị hoặc lỗi kỹ thuật trên App.',
    badgeCls: 'bg-rose-100 text-rose-700 border-rose-200',
    activeCardCls: 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20',
    dotCls: 'bg-rose-500',
    botSuggestions: [
      { label: '1. Hướng dẫn báo lỗi nhanh', text: '1' },
      { label: '2. Gửi ảnh chụp / log lỗi', text: '2' },
      { label: '3. Gặp trực tiếp Dev', text: '3' }
    ]
  },
  {
    code: 'BA',
    shortLabel: 'BA',
    label: 'Yêu cầu tính năng',
    title: 'Thêm tính năng & Nghiệp vụ',
    description: 'Đề xuất tính năng mới, chỉnh sửa luồng sử dụng hoặc góp ý cải tiến App.',
    badgeCls: 'bg-sky-100 text-sky-700 border-sky-200',
    activeCardCls: 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20',
    dotCls: 'bg-sky-500',
    botSuggestions: [
      { label: '1. Cách mô tả tính năng mới', text: '1' },
      { label: '2. Quy trình nâng cấp App', text: '2' },
      { label: '3. Gặp trực tiếp BA', text: '3' }
    ]
  },
  {
    code: 'PM',
    shortLabel: 'PM',
    label: 'Báo giá & Tiến độ',
    title: 'Deal chi phí & Tiến độ dự án',
    description: 'Trao đổi báo giá, hợp đồng, gia hạn bảo trì hoặc kiểm tra deadline bàn giao.',
    badgeCls: 'bg-amber-100 text-amber-800 border-amber-200',
    activeCardCls: 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/20',
    dotCls: 'bg-amber-500',
    botSuggestions: [
      { label: '1. Hỏi báo giá & gói bảo trì', text: '1' },
      { label: '2. Kiểm tra tiến độ / deadline', text: '2' },
      { label: '3. Gặp trực tiếp PM', text: '3' }
    ]
  }
];

export const DEPARTMENT_MAP = Object.fromEntries(DEPARTMENTS.map((d) => [d.code, d]));

export function getDepartmentInfo(code) {
  const normalized = (code || 'DEV').toUpperCase();
  return DEPARTMENT_MAP[normalized] || DEPARTMENTS[0];
}
