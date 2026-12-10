# QUY TẮC & HƯỚNG DẪN DỰ ÁN (PROJECT RULES & GUIDELINES)

Tài liệu này quy định các nguyên tắc làm việc, tiêu chuẩn viết mã nguồn, an toàn hệ thống và quy trình vận hành cho dự án **Hệ thống Chat hỗ trợ khách hàng trực tuyến (Live Chat Support - Đồ án Lập trình mạng máy tính)**.

- **Stack công nghệ đã chốt:** Backend **ASP.NET Core 8 (`System.Net.WebSockets` thuần)** + Frontend **React (Vite + TailwindCSS)** + Database **PostgreSQL**, đóng gói gộp **Single-Origin Docker** (chạy local qua `docker-compose.yml`, deploy 1 nơi trên **Render**).
- **Yêu cầu cốt lõi từ Giảng viên:** Được tự do chọn và kết hợp công nghệ, nhưng **bắt buộc bám sát nền tảng kiến thức môn Lập trình mạng (LTM)** (tự xây dựng tầng giao thức, quản lý đa kết nối, tuần tự hóa gói tin, phát hiện mất kết nối và đồng bộ khi kết nối lại).

---

## 1. NGUYÊN TẮC GIAO TIẾP & PHONG CÁCH LÀM VIỆC
- **Ngôn ngữ:** Luôn luôn trả lời bằng Tiếng Việt.
- **Thái độ:** Trả lời trung thực, khách quan, đi thẳng vào trọng tâm vấn đề kỹ thuật; không nịnh nọt, khen ngợi sáo rỗng hoặc dài dòng.
- **Minh bạch:** Giải thích rõ ràng nguyên nhân lỗi, phương án xử lý và các rủi ro tiềm ẩn (nếu có) trước khi thực thi.

---

## 2. QUY TẮC CƠ SỞ DỮ LIỆU (POSTGRESQL & MIGRATION)
- **Hỏi ý kiến trước khi sửa:** Khi gặp yêu cầu thay đổi cấu trúc cơ sở dữ liệu (Schema, bảng, cột, kiểu dữ liệu, khóa ngoại, index...), **BẮT BUỘC** phải lập kế hoạch chi tiết (Plan) và hỏi ý kiến xác nhận của người dùng trước khi tiến hành thực hiện.
- **Đồng bộ hóa dữ liệu:** Khi cập nhật cơ sở dữ liệu, phải đảm bảo:
  1. Cập nhật script SQL tương ứng trong `database/init.sql`.
  2. Cập nhật `AppDbContext.cs` và mã nguồn khởi tạo dữ liệu tự động (seeding logic) trong `Program.cs` để ứng dụng có thể tự động chạy trên môi trường mới (local hoặc Render) mà không bị crash.

---

## 3. TIÊU CHUẨN PHÁT TRIỂN & VIẾT MÃ NGUỒN (CODING STANDARDS)
- **Kế hoạch trước khi làm:** Luôn lập kế hoạch chi tiết (Implementation Plan) cho tất cả các yêu cầu mới trước khi bắt tay vào chỉnh sửa mã nguồn.
- **Bám sát nền tảng kiến thức môn LTM:** Tuyệt đối **KHÔNG** dùng các thư viện/framework đóng gói sẵn toàn bộ tầng giao tiếp thời gian thực (như SignalR, Socket.IO). Phải dùng `System.Net.WebSockets` thuần trên nền TCP để tự cài đặt:
  1. Quản lý danh sách đa kết nối an toàn luồng (`ConnectionManager` với `ConcurrentDictionary` & vòng lặp bất đồng bộ riêng cho từng Client).
  2. Giao thức gói tin ứng dụng (`ChatPacket` tuần tự hóa JSON).
  3. Cơ chế Heartbeat (`PING`/`PONG`) & Timeout phát hiện rớt mạng.
  4. Cơ chế Auto-Reconnect, hàng đợi Outbox phía Client và đồng bộ tin nhắn bị lỡ (`SYNC_REQUEST`/`SYNC_RESPONSE`).
- **Chú thích (Comments):** Luôn thêm các dòng bình luận ngắn gọn, súc tích và rõ nghĩa vào code khi sinh ra để giải thích logic cốt lõi.
- **Bảo toàn mã nguồn:** Tuyệt đối giữ nguyên các chú thích cũ, tài liệu (docs) và cấu trúc code cũ ở các phần không liên quan trực tiếp đến thay đổi.
- **Kiểm tra biên dịch:** Sau khi chỉnh sửa code Front-end (React) hoặc Back-end (.NET Core), luôn tự động chạy lệnh build kiểm tra (`npm --prefix frontend run build` hoặc `dotnet build backend/LiveChat.Api.csproj`) để đảm bảo không có lỗi cú pháp/biên dịch trước khi kết thúc lượt hỗ trợ.
- **Tự động kiểm thử chủ động:** Chủ động kiểm tra lại hệ thống sau khi làm xong (test build, gọi endpoint API/WebSocket kiểm tra, xác minh tính đúng đắn của tính năng vừa sửa) trước khi hoàn tất lượt.

---

## 4. QUY TẮC VẬN HÀNH & KHỞI CHẠY HỆ THỐNG (DEV WORKFLOW)
- **Front-end (React / Vite - Thư mục `frontend/`):**
  - Chạy môi trường phát triển (Dev Server): `npm --prefix frontend run dev` (mặc định `http://localhost:5173`, proxy API & `/ws` về Backend).
  - Lưu ý: `npm --prefix frontend run build` dùng để đóng gói tệp tĩnh vào `dist/` (hoặc `wwwroot/` khi đóng gói Docker), không phải lệnh chạy dev server.
- **Back-end (ASP.NET Core 8 - Thư mục `backend/`):**
  - Khởi chạy bằng `dotnet run --project backend/LiveChat.Api.csproj` (mặc định `http://localhost:5000`).
  - Tránh chạy `dotnet build` khi tiến trình `dotnet run` đang chạy trên terminal để tránh lock file thực thi.
- **Chạy toàn bộ bằng Docker Compose:**
  - Dùng `docker compose up --build` để chạy đồng bộ PostgreSQL và ứng dụng gộp FE/BE.

---

## 5. AN TOÀN TỆP TIN & QUẢN TRỊ HỆ THỐNG
- **Bảo vệ tệp có sẵn:** Tuyệt đối **KHÔNG** tự ý xóa, di chuyển hoặc đổi tên bất kỳ tệp tin/thư mục sẵn có nào trong dự án (đặc biệt là thư mục tài liệu `LT MMT-*`) khi chưa có sự cho phép rõ ràng.
- **Quy trình khi đề xuất xóa tệp:** Liệt kê danh sách tệp cần xóa, nêu rõ lý do và hỏi ý kiến xác nhận của người dùng trước khi thực thi.
- **Dọn dẹp an toàn:** Chỉ được phép tự động xóa các tệp tin tạm (scratch / temp test scripts) do chính AI tự tạo ra trong phiên làm việc hiện tại để phục vụ kiểm thử.
- **Không tự ý commit Git:** Tuyệt đối không tự ý thực hiện commit mã nguồn lên Git; để người dùng tự review và commit.
- **Giải phóng cổng mạng (Ports):** Nếu trong quá trình chạy thử nghiệm có khởi chạy tiến trình chiếm dụng port (Backend, Vite Dev Server...), bắt buộc phải tắt tiến trình đó để giải phóng cổng sau khi hoàn thành.

---

## 6. TỐI ƯU GIAO DIỆN & SỬ DỤNG CÔNG CỤ (AGENT TOOLS)
- **Tiêu đề công cụ:** Khi gọi các tool, bắt buộc phải đặt `toolSummary` bằng tiếng Việt ngắn gọn, súc tích (từ 2-5 từ) để tiêu đề thông báo hiển thị đẹp mắt, không bị tràn khung.
- **Tránh lệnh dài trên Terminal:** Tuyệt đối **KHÔNG** truyền các câu lệnh shell/powershell/python inline quá dài vào `run_command`.
- **Thực thi script phức tạp:** Tạo file script ngắn trong thư mục scratch rồi chạy file đó bằng câu lệnh ngắn gọn, sau đó dọn dẹp file tạm.
- **Ưu tiên công cụ chuyên biệt:** Ưu tiên dùng `read_file`, `edit_file`, `write_file` thay vì chạy lệnh terminal dài dòng.

---

## 7. CẬP NHẬT NHẬT KÝ THAY ĐỔI (CHANGELOG)
- **Tự động cập nhật:** Sau mỗi lần hoàn thành thay đổi mã nguồn, bắt buộc phải tự động cập nhật tóm tắt các thay đổi vào file `CHANGELOG.md` tại thư mục gốc.
- **Quy tắc 1 ngày 1 mục:** Mỗi ngày làm việc chỉ duy trì **duy nhất 1 heading `## [YYYY-MM-DD]`**. Nếu ngày hôm đó đã có mục trong file rồi thì chỉ gộp/bổ sung các bullet points vào mục đó, tuyệt đối không tạo thêm heading ngày trùng lặp.
- **Ngắn gọn & súc tích:** Nội dung ghi chú phải cô đọng, đi thẳng vào bản chất thay đổi chính.
- **Vị trí chèn:** Các thông tin thay đổi mới bắt buộc phải được tự động chèn vào ngay bên dưới dòng thứ 7 (ngay sau dấu phân cách `---`) để luôn đưa nội dung mới nhất lên đầu file.

---

## 8. QUY TẮC NHẬT KÝ SỬ DỤNG AI (AI USAGE LOG)
- **Minh bạch học thuật:** Mọi hoạt động AI tham gia hỗ trợ dự án (viết code, giải thích khái niệm, sửa lỗi, thiết kế kiến trúc, sinh test case, viết báo cáo) đều được theo dõi tại `AI_USAGE_LOG.md`.
- **Chuẩn biểu mẫu 5 cột:**
  `Thời gian | AI | Nội dung yêu cầu | AI tạo ra | Sinh viên xử lý`
- **Nguyên tắc kiểm soát:** Cột *Sinh viên xử lý* nêu rõ vai trò kiểm tra, đánh giá, tinh chỉnh và kiểm thử thực tế của sinh viên để phục vụ vấn đáp và bảo vệ đồ án.
