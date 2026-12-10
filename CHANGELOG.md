# Nhật ký thay đổi (CHANGELOG)

Tất cả các thay đổi đáng chú ý của dự án **Live Chat Support (Đồ án LTMMT)** được ghi nhận tại đây.

Các cập nhật mới nhất luôn được đặt ở trên cùng.

---

## [2026-12-10] - Khởi tạo & Nâng cấp hệ thống Live Chat Support
- Thiết lập cấu trúc Database PostgreSQL ([init.sql](database/init.sql)) gồm 3 bảng `users`, `chat_sessions`, `messages` kèm index chống trùng lặp tin nhắn `client_msg_id`.
- Xây dựng Backend ASP.NET Core 8 (`backend/`) sử dụng `System.Net.WebSockets` thuần, `ConnectionManager`, `ChatWebSocketHandler`, `HeartbeatMonitorService`, REST API JWT Auth/Sessions và tự động init/seeding dữ liệu mẫu trong `Program.cs`.
- Xây dựng Frontend React (`frontend/`) với `LiveChatWsClient` hỗ trợ Heartbeat `PING/PONG`, Auto-Reconnect, Outbox Queue, `SYNC_REQUEST`/`SYNC_RESPONSE`, giao diện Customer Chat, Agent Dashboard đa tab và bảng Network Packet Log.
- Cấu hình đóng gói Single-Origin Docker (`Dockerfile`, `docker-compose.yml`) và Render Blueprint (`render.yaml`) để chạy local hoặc deploy 1 nơi miễn phí.
- Tối ưu `.dockerignore` theo cơ chế allowlist (khắc phục lỗi `short read / unexpected EOF` trên Docker BuildKit), tinh chỉnh truy vấn `SessionsController` và chuyển cổng host Docker sang `8088:8080` (App) và `5439:5432` (PostgreSQL).
- Bổ sung 4 tính năng nâng cao (không thay đổi schema PostgreSQL): Auto-Reply Bot nội bộ (`AutoReplyBotService`, tài khoản seed `system_bot` + nút gợi ý nhanh khi `WAITING`), chỉ báo `TYPING` real-time, trạng thái tin nhắn `SENT`/`DELIVERED`/`READ` (`MSG_READ` & `MSG_STATUS_UPDATE`), và Bảng Giám sát kết nối Server (`GET /api/monitor/connections` + `ServerMonitorModal`).
- Kiểm thử thành công thực tế trên Docker Compose (`http://localhost:8088`) toàn bộ các luồng Auth, Sessions, WebSocket thuần, Reconnect Sync, Auto-Bot, Typing, Read Status và Live Monitor.
- Nâng cấp `README.md` đầy đủ sơ đồ kiến trúc Mermaid, bảng gói tin `ChatPacket`, cấu trúc thư mục, kịch bản test nhanh và hướng dẫn deploy Render.
