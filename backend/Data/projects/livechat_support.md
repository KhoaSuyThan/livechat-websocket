# Dự án: Hệ thống Live Chat Support (LTMMT)

## 1. Tổng quan & Mục tiêu
- **Tên dự án:** Hệ thống Chat hỗ trợ khách hàng trực tuyến — Live Chat Support (Cổng hỗ trợ phòng ban IT Outsource).
- **Trạng thái:** Đang vận hành · Hoàn thiện bảo vệ đồ án môn Lập trình mạng máy tính (LTMMT).
- **Mô hình kiến trúc:** Client–Server 3 tầng Single-Origin (Frontend React build tĩnh phục vụ trực tiếp từ `wwwroot` của Backend ASP.NET Core 8 trên cùng 1 cổng `8088`, tránh lỗi CORS và deploy gọn 1 nơi trên Render/Docker).

## 2. Công nghệ sử dụng
- **Backend:** ASP.NET Core 8 (.NET 8), **WebSocket thuần (`System.Net.WebSockets`)** trên nền TCP (không dùng SignalR hay Socket.IO), Entity Framework Core + Npgsql.
- **Frontend:** React 18, Vite, TailwindCSS, Lucide Icons, Web Audio API.
- **Cơ sở dữ liệu:** PostgreSQL 16 (`users`, `customer_projects`, `chat_sessions`, `messages`, `attachments`, `message_reactions`, `quick_replies`, `notifications`).
- **AI Chatbot:** Tích hợp Groq API (`llama-3.1-8b-instant`) đọc tài liệu công ty & tài liệu dự án riêng theo `customer_id`, có Guardrail chống hỏi ngoài lề, giới hạn 10 lượt AI/phiên và fallback Rule-based.
- **Đóng gói & Triển khai:** Docker Multi-stage Build, Docker Compose (App `:8088` + PostgreSQL `:5439`) và Render Blueprint (`render.yaml`).

## 3. Các kỹ thuật Lập trình mạng cốt lõi
- **Giao thức gói tin `ChatPacket` (JSON):** Chuẩn hóa toàn bộ gói tin tầng ứng dụng (`PING/PONG`, `CHAT_MSG`, `MSG_ACK`, `TYPING`, `MSG_READ`, `MSG_STATUS_UPDATE`, `MSG_RECALL`, `MSG_EDIT`, `MSG_REACTION`, `MSG_PIN`, `SYNC_REQUEST/SYNC_RESPONSE`, `SESSION_ASSIGNED/UPDATED/TRANSFERRED/CLOSED`, `NOTIFICATION_NEW`, `PRESENCE_UPDATE`, `PROFILE_UPDATED`, `ERROR`).
- **Đa luồng & đồng bộ tài nguyên:** `ConnectionManager` dùng `ConcurrentDictionary` quản lý đa kết nối + `SemaphoreSlim` (`SendLock`) chống xung đột ghi song song trên cùng 1 WebSocket.
- **Phân tải xoay vòng (`RoundRobinAssignerService`):** Tự động phân công phiên chat cho đội ngũ 7 nhân viên cố định (`1 PM`, `1 BA`, `3 Dev`, `2 QA`), ưu tiên nhân viên đang Online, xoay vòng thread-safe và bắn thông báo Chuông real-time (lưu DB cho cả lúc Offline).
- **Độ tin cậy & phục hồi kết nối:** Heartbeat `PING`/`PONG` mỗi 5s kèm đo **RTT (ms)**, Server timeout 25s (`HeartbeatMonitorService`), Auto-Reconnect Exponential Backoff (`1s → 2s → 4s → 8s`), hàng đợi **Outbox** (`localStorage`) + chống trùng `client_msg_id` (Idempotency), và đồng bộ tin bị lỡ (`SYNC_REQUEST`/`SYNC_RESPONSE`).
- **Bảo mật & Chịu tải:** JWT HS256 + BCrypt (mật khẩu mạnh ≥ 8 ký tự có chữ, số, ký tự đặc biệt), tách dự án theo JWT `customer_id`, Rate Limiting tầng WebSocket (`10 tin / 5s`) & Auth (`15 req / phút / IP`), trần `64 KB`/khung JSON WebSocket, tối đa `2000` ký tự/tin nhắn, HTTP Security Headers.
- **Công cụ quan sát & Thực nghiệm:** Nút Giả lập rớt mạng, Network Packet Log, Giám sát Server (Socket, IP, RTT, Bytes nhận/gửi, số gói bị Rate Limit). Kết quả Load Test 30 kết nối WebSocket đồng thời: mở trong `146 ms`, RTT trung bình `25.2 ms`, `90/90` ACK (`100%`), thông lượng `84.2 msg/s`, `0` tin trùng, chặn chính xác `2/12` gói flood.
