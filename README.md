# Hệ thống Chat hỗ trợ khách hàng trực tuyến (Live Chat Support)

> Đồ án môn **Lập trình mạng máy tính (LTMMT)** — Ứng dụng hỗ trợ khách hàng thời gian thực theo mô hình **Client–Server**, sử dụng **WebSocket thuần (`System.Net.WebSockets`)** trên nền TCP, **ASP.NET Core 8**, **React (Vite + TailwindCSS)** và **PostgreSQL 16**.

---

## 1. Giới thiệu & Đối chiếu kiến thức môn Lập trình mạng

Hệ thống giải quyết bài toán **Live Chat Support**: nhiều khách hàng kết nối đồng thời để trao đổi với đội ngũ nhân viên hỗ trợ, nhân viên tiếp nhận nhiều phiên chat song song, lưu trữ toàn bộ lịch sử hội thoại và tự động xử lý khi mất kết nối mạng rồi kết nối lại.

Dự án **không dùng** các framework đóng gói sẵn tầng real-time (như SignalR hay Socket.IO), mà tự cài đặt trực tiếp trên `System.Net.WebSockets` để bám sát nền tảng kiến thức môn học:

| Kiến thức nền tảng LTM | Triển khai thực tế trong dự án |
| :--- | :--- |
| **Mô hình Client–Server trên TCP** | WebSocket thuần (`/ws`) chạy trên nền TCP, giao tiếp hai chiều toàn song công. |
| **Đa luồng & đồng bộ tài nguyên** | `ConnectionManager` dùng `ConcurrentDictionary` quản lý đa kết nối + `SemaphoreSlim` đồng bộ hóa `SendAsync` an toàn luồng. |
| **Tuần tự hóa đối tượng** | Chuẩn hóa mọi thông điệp thành đối tượng gói tin `ChatPacket` (JSON) trước khi truyền qua luồng mạng. |
| **Phát hiện mất kết nối & phục hồi** | Cơ chế Heartbeat (`PING`/`PONG`), `HeartbeatMonitorService` (timeout 25s), Auto-Reconnect (Exponential Backoff), Outbox Queue và `SYNC_REQUEST`/`SYNC_RESPONSE`. |

---

## 2. Kiến trúc hệ thống

Hệ thống được thiết kế theo mô hình **3 tầng Single-Origin** (React build tĩnh được phục vụ trực tiếp từ `wwwroot` của ASP.NET Core 8, tránh lỗi CORS và dễ dàng deploy 1 nơi duy nhất):

```mermaid
flowchart LR
    subgraph Clients["Trình duyệt (React SPA)"]
        C["Customer UI<br/>(Auto-Bot + Outbox + Reconnect)"]
        A["Agent Dashboard<br/>(Đa tab + Live Monitor)"]
    end

    subgraph Server["ASP.NET Core 8 (Docker Container)"]
        SF["Static Files (wwwroot)"]
        API["REST API (/api/*)<br/>JWT Auth, Sessions, Monitor"]
        WS["WebSocket Gateway (/ws)<br/>System.Net.WebSockets thuần"]
        CM["ConnectionManager<br/>(ConcurrentDictionary + SemaphoreSlim)"]
        HB["HeartbeatMonitorService"]
        BOT["AutoReplyBotService"]
    end

    DB[("PostgreSQL 16<br/>users, chat_sessions, messages")]

    C <-->|"HTTP / WS"| Server
    A <-->|"HTTP / WS"| Server
    WS --> CM
    WS --> HB
    WS --> BOT
    API --> DB
    WS --> DB
```

---

## 3. Tính năng chính

- **Xác thực & phân quyền (JWT):** Đăng ký, đăng nhập cho Khách hàng (`CUSTOMER`) và Nhân viên (`AGENT`), mã hóa mật khẩu bằng BCrypt.
- **Hàng đợi & tiếp nhận nhiều phiên song song:**
  - Khách hàng tạo phiên hỗ trợ (`WAITING`) ➔ hiển thị tức thì trên hàng đợi của toàn bộ Nhân viên đang online.
  - Nhân viên chủ động bấm **Tiếp nhận** (`ACTIVE`, xử lý atomic tránh 2 nhân viên nhận trùng 1 phiên) và chat nhiều tab khách hàng cùng lúc, có badge đếm tin chưa đọc.
- **Auto-Reply Bot (Rule-based khi `WAITING`):**
  - Tự động gửi lời chào và phản hồi nhanh theo từ khóa hoặc nút gợi ý (`1. Giờ làm việc`, `2. Báo lỗi kỹ thuật`, `3. Gặp nhân viên trực tiếp`) trong lúc chờ.
  - Tự động dừng ngay khi Nhân viên tiếp nhận phiên.
- **Tương tác thời gian thực đầy đủ:**
  - Chỉ báo đang gõ (`TYPING`) theo thời gian thực (không ghi DB).
  - Trạng thái tin nhắn: `Đang chờ gửi (Outbox)` ➔ `Đã gửi (1 tích)` ➔ `Đã nhận (2 tích)` ➔ `Đã xem (2 tích xanh)`.
  - Trạng thái `Online / Offline` của đối phương cập nhật tức thì.
- **Xử lý mất kết nối & kết nối lại:**
  - Heartbeat `PING`/`PONG` mỗi 5 giây; tự động Reconnect theo Exponential Backoff (`1s → 2s → 4s → 8s`).
  - Hàng đợi **Outbox** (`localStorage`) lưu tin nhắn gửi lúc mất mạng và đẩy lên khi có mạng lại, chống trùng lặp bằng `client_msg_id`.
  - Đồng bộ chính xác các tin nhắn bị lỡ (`SYNC_REQUEST`/`SYNC_RESPONSE` theo `lastServerMsgId`).
- **Công cụ trực quan phục vụ demo & bảo vệ:**
  - Nút **Giả lập rớt mạng / Kết nối lại** ngay trên thanh công cụ.
  - Bảng **Log gói tin (Network Packet Log)** hiển thị từng gói `PING`, `PONG`, `CHAT_MSG`, `MSG_ACK`, `SYNC_REQUEST`...
  - Cửa sổ **Giám sát Server (Live Monitor)** cho Nhân viên xem số Socket đang mở, địa chỉ IP, thời gian Heartbeat gần nhất và bộ đếm gói tin Nhận/Gửi.

---

## 4. Giao thức gói tin (`ChatPacket`) & Cơ sở dữ liệu

### Các loại gói tin WebSocket (`type`)
| Loại gói tin | Hướng | Mục đích |
| :--- | :---: | :--- |
| `PING` / `PONG` | C ⇄ S | Heartbeat kiểm tra kết nối sống (mỗi 5s, timeout 25s trên Server). |
| `CHAT_MSG` | C ⇄ S | Gửi/nhận nội dung tin nhắn kèm `clientMsgId` và `serverMsgId`. |
| `MSG_ACK` | S ➔ C | Server xác nhận đã lưu DB thành công kèm trạng thái `SENT`/`DELIVERED`. |
| `TYPING` | C ⇄ S | Thông báo đang nhập tin nhắn theo thời gian thực. |
| `MSG_READ` / `MSG_STATUS_UPDATE` | C ⇄ S | Đánh dấu đã đọc và cập nhật 2 dấu tích `DELIVERED`/`READ`. |
| `SYNC_REQUEST` / `SYNC_RESPONSE` | C ⇄ S | Đồng bộ tin nhắn bị lỡ (`id > lastServerMsgId`) khi kết nối lại. |
| `SESSION_CREATED` / `ACCEPTED` / `CLOSED` | S ➔ C | Đồng bộ vòng đời phiên chat theo thời gian thực. |
| `PRESENCE_UPDATE` | S ➔ C | Cập nhật trạng thái Online / Offline của Khách hàng & Nhân viên. |

### Cơ sở dữ liệu PostgreSQL ([database/init.sql](database/init.sql))
- `users`: Lưu tài khoản khách hàng, nhân viên và tài khoản nội bộ `system_bot`.
- `chat_sessions`: Lưu phiên hỗ trợ (`WAITING`, `ACTIVE`, `CLOSED`).
- `messages`: Lưu lịch sử hội thoại, đánh index `(session_id, id)` để sync nhanh và unique index `(session_id, sender_id, client_msg_id)` chống trùng tin nhắn.

---

## 5. Cấu trúc thư mục

```text
.
├── backend/                  # ASP.NET Core 8 (Web API + WebSocket thuần)
│   ├── Controllers/          # AuthController, SessionsController, MonitorController, HealthController
│   ├── Data/                 # AppDbContext (EF Core + Npgsql)
│   ├── Models/               # User, ChatSession, Message, ChatPacket, ApiDtos
│   ├── Services/             # ConnectionManager, ChatWebSocketHandler, HeartbeatMonitorService, AutoReplyBotService, JwtService
│   └── Program.cs            # Khởi tạo schema, auto-seeding, phục vụ Static Files & /ws
├── frontend/                 # React 18 + Vite + TailwindCSS
│   └── src/
│       ├── components/       # ConnectionStatusBar, ChatMessageList, NetworkLogPanel, ServerMonitorModal
│       ├── hooks/            # useLiveChat (quản lý state phiên, tin nhắn, Typing, Read)
│       ├── pages/            # LoginPage, CustomerChatPage, AgentDashboardPage
│       └── services/         # api.js, wsClient.js (Heartbeat, Reconnect, Outbox, Sync)
├── database/init.sql         # Script khởi tạo schema PostgreSQL
├── Dockerfile                # Multi-stage build gộp React dist vào wwwroot .NET 8
├── docker-compose.yml        # Chạy local trọn bộ (App :8088 + PostgreSQL :5439)
└── render.yaml               # Render Blueprint deploy 1 nơi miễn phí
```

---

## 6. Tài khoản mẫu (tự động khởi tạo khi chạy)

| Vai trò | Tên đăng nhập | Mật khẩu | Ghi chú |
| :--- | :---: | :---: | :--- |
| Kỹ thuật (Dev) | `dev1` | `123456` | Tiếp nhận báo lỗi / bug App, mặc định lọc hàng đợi `DEV` |
| Phân tích nghiệp vụ (BA) | `ba1` | `123456` | Tiếp nhận yêu cầu thêm tính năng, mặc định lọc hàng đợi `BA` |
| Quản lý dự án (PM) | `pm1` | `123456` | Tiếp nhận báo giá & tiến độ, mặc định lọc hàng đợi `PM` |
| Khách hàng 1 | `customer1` | `123456` | Chọn bộ phận cần liên hệ khi mở hộp thoại, có thể đăng ký mới |

---

## 7. Hướng dẫn cài đặt & chạy hệ thống

### Cách 1: Chạy trọn bộ bằng Docker Compose *(Khuyên dùng)*
Yêu cầu: Đã cài và khởi động **Docker Desktop**.

```bash
docker compose up --build
```

- **Truy cập ứng dụng Web:** `http://localhost:8088`
- **Cổng PostgreSQL (nếu kết nối bằng pgAdmin/DBeaver):** `localhost:5439` (`db: livechat_db`, `user: postgres`, `pass: postgres_password`)
- **Dừng hệ thống:** Nhấn `Ctrl + C` hoặc chạy `docker compose down`.

### Cách 2: Chạy chế độ phát triển (Dev riêng lẻ)
Yêu cầu: .NET 8 SDK, Node.js 20+, PostgreSQL (cổng `5439` theo `backend/appsettings.json`).

```bash
# Terminal 1 - Chạy PostgreSQL qua Docker
docker compose up -d postgres

# Terminal 2 - Chạy Backend (.NET 8, cổng 5000)
dotnet run --project backend/LiveChat.Api.csproj

# Terminal 3 - Chạy Frontend (React Vite, cổng 5173)
npm --prefix frontend install
npm --prefix frontend run dev
```

Truy cập `http://localhost:5173`.

---

## 8. Kịch bản kiểm thử nhanh trên local

1. Mở **3 cửa sổ trình duyệt độc lập** tại `http://localhost:8088`:
   - Cửa sổ 1 (thường): Đăng nhập `agent1` / `123456`.
   - Cửa sổ 2 (ẩn danh): Đăng nhập `customer1` / `123456`.
   - Cửa sổ 3 (trình duyệt/profile khác): Đăng ký `customer2` / `123456`.
2. **Đa phiên & Auto-Bot:** `customer1` & `customer2` tạo phiên ➔ thử bấm gợi ý nhanh của Bot ➔ `agent1` bấm **Tiếp nhận** cả 2 phiên và nhắn tin qua lại trên 2 tab.
3. **Typing & Đã xem:** Gõ phím để xem chỉ báo *đang nhập*, kiểm tra trạng thái **2 dấu tích xanh Đã xem** và bấm **F5** để kiểm tra lịch sử từ PostgreSQL.
4. **Mất kết nối & Reconnect Sync:** Bật **Log gói tin**, bấm **Giả lập rớt mạng** ở khách ➔ gửi tin từ cả 2 phía ➔ bấm **Kết nối lại mạng** để xem tự động đồng bộ tin bị lỡ (`SYNC_RESPONSE`) và đẩy hàng đợi Outbox lên Server không trùng lặp.
5. **Giám sát Server:** Ở màn hình `agent1`, bấm **Giám sát Server** để xem trực tiếp các kết nối WebSocket, IP và thống kê gói tin.

---

## 9. Hướng dẫn Deploy 1 nơi miễn phí trên Render

1. Push mã nguồn lên GitHub repository.
2. Đăng nhập [Render](https://render.com) ➔ chọn **New +** ➔ **Blueprint** ➔ chọn repository vừa push.
3. Render tự động đọc [render.yaml](render.yaml), khởi tạo **Render PostgreSQL (Free)** và build **Docker Web Service** gộp chung Frontend + Backend tại một đường dẫn `https://<app>.onrender.com`.

*(Lưu ý: Gói Free của Render Web Service sẽ tạm ngủ sau 15 phút không truy cập và cần ~30–50 giây để khởi động lại ở lượt mở đầu tiên).*
