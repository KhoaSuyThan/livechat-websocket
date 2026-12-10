---
name: quality-gate
description: Quy trình kiểm soát chất lượng, tự động kiểm tra biên dịch .NET/React, cập nhật CHANGELOG và ghi nhật ký AI_USAGE_LOG trước khi bàn giao.
---

# Kỹ năng Kiểm soát Chất lượng & Bàn giao (`quality-gate`)

Kỹ năng này bắt buộc kích hoạt trước khi kết thúc bất kỳ lượt chỉnh sửa mã nguồn nào trên dự án **Live Chat Support**.

## 1. Các bước Kiểm tra Tự động Bắt buộc
1. **Kiểm tra Biên dịch Backend (ASP.NET Core 8):**
   * Chạy lệnh kiểm tra cú pháp và build: `dotnet build backend/LiveChat.Api.csproj --no-incremental` (hoặc `dotnet build backend/LiveChat.Api.csproj`).
   * **Lưu ý khóa file:** Nếu tiến trình `dotnet run` đang chạy ở terminal khác, hãy dừng server trước khi build lại để tránh lỗi lock file.
   * Tiêu chuẩn đạt: `0 Error(s)`.
2. **Kiểm tra Biên dịch Frontend (React / Vite - `frontend/`):**
   * Chạy lệnh: `npm --prefix frontend run build`.
   * Tiêu chuẩn đạt: Đóng gói thành công, không phát sinh lỗi cú pháp hay thiếu import component.
3. **Kiểm tra Chủ động (Active Testing):**
   * Xác minh luồng REST API, WebSocket, Heartbeat và đồng bộ lịch sử liên quan đến tính năng vừa thay đổi, sau đó tắt các tiến trình test để giải phóng port.

## 2. Quy tắc Cập nhật `CHANGELOG.md`
* Luôn cập nhật tóm tắt các thay đổi vào file `CHANGELOG.md` tại thư mục gốc.
* **Quy tắc 1 ngày 1 mục:** Mỗi ngày làm việc chỉ duy trì **duy nhất 1 heading `## [YYYY-MM-DD]`**. Nếu ngày đó đã có mục thì chỉ gộp/bổ sung các bullet points vào mục của ngày đó, không tạo thêm heading ngày trùng lặp.
* **Vị trí bắt buộc:** Chèn nội dung mới nhất ngay bên dưới dòng thứ 7 (ngay sau dấu phân cách `---`).
* **Định dạng tiêu đề:** `## [YYYY-MM-DD] - <Tiêu đề ngắn gọn bằng Tiếng Việt>`.
* **Nội dung:** Ngắn gọn, súc tích, đi thẳng vào cốt lõi thay đổi kỹ thuật.

## 3. Quy tắc Cập nhật Nhật ký `AI_USAGE_LOG.md`
* Cập nhật mỗi phiên làm việc để đảm bảo tính minh bạch học thuật theo chuẩn 5 cột:
  ```text
  | Thời gian | AI | Nội dung yêu cầu | AI tạo ra | Sinh viên xử lý |
  ```
* Cột *Sinh viên xử lý* nêu rõ vai trò kiểm tra, đánh giá, kiểm thử thực tế của sinh viên.

## 4. Bàn giao & Minh chứng
* Trình bày minh chứng rõ ràng: kết quả build pass, file đã thay đổi, các điểm cốt lõi kỹ thuật (không tự ý commit Git).
