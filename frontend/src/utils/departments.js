export const DEPARTMENTS = [
  {
    code: 'PM',
    shortLabel: 'PM',
    label: 'Báo giá & Tiến độ',
    title: 'Quản lý dự án (PM)',
    description: 'Tư vấn báo giá, hợp đồng, lộ trình triển khai & tiến độ bàn giao dự án.',
    badgeCls: 'bg-amber-100 text-amber-800 border-amber-200',
    activeCardCls: 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/20',
    dotCls: 'bg-amber-500',
    botSuggestions: [
      { label: '1. Khung báo giá & gói bảo trì', text: '1' },
      { label: '2. Kiểm tra tiến độ / deadline', text: '2' },
      { label: '3. Quy trình hợp đồng & thanh toán', text: '3' }
    ]
  },
  {
    code: 'BA',
    shortLabel: 'BA',
    label: 'Tính năng & Nghiệp vụ',
    title: 'Phân tích nghiệp vụ (BA)',
    description: 'Đề xuất làm mới, thêm/chỉnh sửa tính năng và luồng nghiệp vụ Web/App.',
    badgeCls: 'bg-sky-100 text-sky-700 border-sky-200',
    activeCardCls: 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20',
    dotCls: 'bg-sky-500',
    botSuggestions: [
      { label: '1. Cách mô tả tính năng mới', text: '1' },
      { label: '2. Quy trình nâng cấp tính năng', text: '2' },
      { label: '3. Gửi ảnh phác thảo / tài liệu', text: '3' }
    ]
  },
  {
    code: 'DEV',
    shortLabel: 'Dev',
    label: 'Kỹ thuật / Sửa lỗi',
    title: 'Lập trình viên (Dev)',
    description: 'Hỗ trợ kỹ thuật, xử lý sự cố hệ thống, lỗi server, API và tích hợp.',
    badgeCls: 'bg-rose-100 text-rose-700 border-rose-200',
    activeCardCls: 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20',
    dotCls: 'bg-rose-500',
    botSuggestions: [
      { label: '1. Hướng dẫn báo lỗi kỹ thuật', text: '1' },
      { label: '2. Gửi ảnh chụp / file log lỗi', text: '2' },
      { label: '3. Chính sách bảo hành & SLA', text: '3' }
    ]
  },
  {
    code: 'QA',
    shortLabel: 'QA',
    label: 'Kiểm thử / Báo Bug',
    title: 'Kiểm thử chất lượng (QA)',
    description: 'Tiếp nhận báo lỗi giao diện/chức năng, kiểm thử & nghiệm thu (UAT).',
    badgeCls: 'bg-violet-100 text-violet-700 border-violet-200',
    activeCardCls: 'border-violet-500 bg-violet-50/70 ring-2 ring-violet-500/20',
    dotCls: 'bg-violet-500',
    botSuggestions: [
      { label: '1. Mẫu báo lỗi (Bug) nhanh', text: '1' },
      { label: '2. Quy trình nghiệm thu UAT', text: '2' },
      { label: '3. Gửi ảnh chụp màn hình lỗi', text: '3' }
    ]
  }
];

export const DEPARTMENT_MAP = Object.fromEntries(DEPARTMENTS.map((d) => [d.code, d]));

export function getDepartmentInfo(code) {
  if (!code) return null;
  const normalized = code.toUpperCase();
  return DEPARTMENT_MAP[normalized] || null;
}

export const SUPPORT_PROJECTS = [
  'Web E-Commerce (Bán hàng)',
  'App Mobile (iOS / Android)',
  'Hệ thống CRM / Quản trị nội bộ',
  'Dự án mới / Tư vấn làm Web-App'
];

export const COMPANY_FAQ_SUGGESTIONS = [
  { label: 'Dịch vụ & Công nghệ làm Web/App', text: 'Công ty cung cấp dịch vụ và công nghệ gì?' },
  { label: 'Quy trình triển khai dự án', text: 'Quy trình triển khai dự án như thế nào?' },
  { label: 'Khung báo giá tham khảo', text: 'Cho mình xin khung báo giá làm Web/App tham khảo' },
  { label: 'Giờ làm việc & Bảo hành', text: 'Giờ làm việc và chính sách bảo hành thế nào?' }
];
