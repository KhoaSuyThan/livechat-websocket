# Hệ thống Chat hỗ trợ khách hàng trực tuyến (Live Chat Support — IT Outsource)

> Đồ án môn **Lập trình mạng máy tính (LTMMT)** — Ứng dụng hỗ trợ khách hàng thời gian thực theo mô hình **Client–Server**, sử dụng **WebSocket thuần (`System.Net.WebSockets`)** trên nền TCP, **ASP.NET Core 8**, **React (Vite + TailwindCSS)** và **PostgreSQL 16**.
>
> **Demo trực tuyến (Render):** https://livechat-support-ltmmt.onrender.com *(Gói Free có thể mất ~30–50 giây để khởi động ở lượt mở đầu tiên).*

---

## 1. Giới thiệu & Đối chiếu kiến thức môn Lập trình mạng

Hệ thống giải quyết bài toán **Live Chat Support** cho phòng ban **IT Outsource** (hỗ trợ làm Web/App, thêm tính năng, sửa lỗi kỹ thuật, kiểm thử UAT): nhiều khách hàng kết nối đồng thời, tự động phân phối xoay vòng (Round-Robin) tới đội ngũ nhân viên cố định theo 4 phòng ban (`PM`, `BA`, `Dev`, `QA`), nhân viên tiếp nhận nhiều phiên song song, lưu lịch sử hội thoại và tự động phục hồi khi mất kết nối mạng rồi kết nối lại.

Dự án **không dùng** framework đóng gói sẵn tầng real-time (như SignalR hay Socket.IO), mà tự cài đặt trực tiếp trên `System.Net.WebSockets` bám sát giáo trình môn học:

| Kiến thức nền tảng LTMMT | Triển khai thực tế trong dự án |
| :--- | :--- |
| **Mô hình Client–Server trên TCP (Bài 1, 5)** | WebSocket thuần (`/ws`) song công (full-duplex) trên nền TCP, phục vụ song song REST API (`/api/*`). |
| **Luồng nhập xuất & truyền nhị phân (Bài 2)** | Đọc/ghi khung tin WebSocket UTF-8 + tải lên/tải xuống tệp, hình ảnh, ghi âm thoại (`BYTEA`, `Accept-Ranges: bytes`). |
| **Đa luồng & đồng bộ tài nguyên (Bài 3, 5)** | `ConnectionManager` dùng `ConcurrentDictionary` + `SemaphoreSlim` (`SendLock`) chống xung đột ghi; `RoundRobinAssignerService` phân tải xoay vòng an toàn luồng theo trạng thái Online/Offline. |
| **Tuần tự hóa đối tượng (Bài 4)** | Chuẩn hóa mọi thông điệp thành gói tin ứng dụng `ChatPacket` (JSON) trước khi truyền qua luồng mạng. |
| **Độ tin cậy, đo lường & bảo vệ Server** | Heartbeat `PING`/`PONG` kèm đo **RTT (ms)**, đếm **Bytes nhận/gửi**, timeout 25s (`HeartbeatMonitorService`), **Rate Limiting** chống flood (`10 tin / 5s`), Auto-Reconnect (Exponential Backoff), Outbox Queue (`client_msg_id` chống trùng) và `SYNC_REQUEST`/`SYNC_RESPONSE`. |

---

## 2. Kiến trúc hệ thống

Hệ thống thiết kế theo mô hình **3 tầng Single-Origin** (React build tĩnh phục vụ trực tiếp từ `wwwroot` của ASP.NET Core 8):

```mermaid
flowchart LR
    subgraph Clients["Trình duyệt (React SPA)"]
        C["Customer UI<br/>(Mở chat ngay · Dự án riêng · Outbox · RTT)"]
        A["Agent Dashboard<br/>(Đa tab · Chuông Thông báo · Live Monitor)"]
    end

    subgraph Server["ASP.NET Core 8 (Docker Container)"]
        SF["Static Files (wwwroot)"]
        API["REST API (/api/*)<br/>JWT Auth, Sessions, Projects, Notifications, Monitor"]
        WS["WebSocket Gateway (/ws)<br/>System.Net.WebSockets + Rate Limiter"]
        CM["ConnectionManager<br/>(ConcurrentDictionary + SemaphoreSlim + RTT/Bytes)"]
        RR["RoundRobinAssignerService<br/>(Phân công xoay vòng 4 phòng ban)"]
        HB["HeartbeatMonitorService"]
        BOT["AutoReplyBotService<br/>(Groq API + company_kb.md + Guardrail)"]
    end

    DB[("PostgreSQL 16<br/>users, customer_projects, chat_sessions,<br/>messages, attachments, notifications")]

    C <-->|"HTTP / WS"| Server
    A <-->|"HTTP / WS"| Server
    WS --> CM
    WS --> HB
    WS --> BOT
    API --> RR
    API --> DB
    WS --> DB
```

---

## 3. Tính năng chính

- **Xác thực & phân quyền (JWT + BCrypt):**
  - **7 nhân viên cố định** theo 4 phòng ban (`1 PM`, `1 BA`, `3 Dev`, `2 QA`), khóa không cho tự đăng ký tài khoản nhân viên.
  - Khách hàng tự đăng ký mới (có xác nhận mật khẩu & ẩn/hiện mật khẩu); dự án của từng khách gắn cứng theo `customer_id` (truy vấn qua JWT, không lộ dữ liệu giữa các khách).
- **Khung chat mở ngay & Chatbot IT Outsource (Groq API + Guardrail):**
  - Khách đăng nhập là vào ngay khung chat mới với lời chào của Chatbot, chọn **Dự án của riêng mình**, chọn **Phòng ban (`PM`/`BA`/`Dev`/`QA`)** hoặc hỏi nhanh FAQ công ty.
  - Chatbot tích hợp **Groq API** đọc tài liệu [backend/Data/company_kb.md](backend/Data/company_kb.md) kèm **Guardrail chống hỏi ngoài lề** (từ chối giải toán, bài tập, prompt injection) và tự động fallback về Rule-based khi chưa cấu hình key hoặc lỗi mạng.
  - Trong lúc chờ nhân viên bấm vào thông báo để trả lời, Chatbot tiếp tục hỗ trợ bình thường và tự dừng ngay khi nhân viên gửi tin nhắn đầu tiên (`bot_active = false`).
- **Phân công Round-Robin & Nút Chuông Thông báo:**
  - Khi khách chọn phòng ban (hoặc nhân viên chuyển bộ phận), `RoundRobinAssignerService` tự động xoay vòng gán phiên cho 1 nhân viên cụ thể (ưu tiên người đang Online; nếu cả phòng ban Offline vẫn xoay vòng gán và lưu thông báo vào PostgreSQL).
  - Nút **Chuông Thông báo** trên Header hiển thị badge chưa đọc, đẩy real-time qua `NOTIFICATION_NEW`; click vào thông báo nhảy thẳng tới tab đoạn chat đó.
- **Trải nghiệm chat thời gian thực & phục hồi mạng:**
  - `Online/Offline`, chỉ báo `TYPING`, `Đã gửi / Đã nhận / Đã xem`, Reply, Reaction (nhấn đúp thả `❤️`), sửa/thu hồi/ghim tin, tìm kiếm, lưu bản nháp `[Nháp]`, mẫu câu nhanh `/`, gửi ảnh/tệp (kéo thả, `Ctrl+V`), tin nhắn thoại `VOICE`, Kho lưu trữ Media, đổi Avatar & 6 ảnh nền khung chat.
  - Đo **Ping RTT (ms)** ngay trên thanh trạng thái, **Rate Limiting** chống spam (`10 tin / 5s`), nút **Giả lập rớt mạng**, **Network Packet Log** và **Giám sát Server** (Socket, IP, RTT, Bytes nhận/gửi, số gói bị Rate Limit).

---

## 4. Giao thức gói tin (`ChatPacket`) & Cơ sở dữ liệu

### Các loại gói tin WebSocket (`type`)
| Loại gói tin | Hướng | Mục đích |
| :--- | :---: | :--- |
| `PING` / `PONG` | C ⇄ S | Heartbeat mỗi 5s (timeout 25s trên Server), kèm `sentAtMs` đo độ trễ **RTT (ms)**. |
| `CHAT_MSG` | C ⇄ S | Gửi/nhận tin nhắn (`TEXT`/`IMAGE`/`FILE`/`VOICE`) kèm `clientMsgId` và `serverMsgId`. |
| `MSG_ACK` | S ➔ C | Server xác nhận đã lưu DB kèm trạng thái `SENT`/`DELIVERED` và xóa khỏi Outbox. |
| `TYPING` | C ⇄ S | Thông báo đang nhập tin nhắn theo thời gian thực (không ghi DB). |
| `MSG_READ` / `MSG_STATUS_UPDATE` | C ⇄ S | Đánh dấu đã đọc và cập nhật 2 dấu tích `DELIVERED`/`READ`. |
| `MSG_RECALL` / `MSG_EDIT` / `MSG_REACTION` / `MSG_PIN` | C ⇄ S | Thu hồi, chỉnh sửa (15 phút), thả cảm xúc và ghim tin nhắn. |
| `SYNC_REQUEST` / `SYNC_RESPONSE` | C ⇄ S | Đồng bộ tin nhắn bị lỡ (`id > lastServerMsgId`) khi kết nối lại. |
| `SESSION_ASSIGNED` / `UPDATED` / `TRANSFERRED` / `CLOSED` | S ➔ C | Đồng bộ vòng đời phiên chat, phân công Round-Robin và trạng thái `botActive`. |
| `NOTIFICATION_NEW` | S ➔ C | Đẩy thông báo phiên mới/chuyển bộ phận lên nút Chuông của nhân viên. |
| `PRESENCE_UPDATE` / `PROFILE_UPDATED` | S ➔ C | Cập nhật trạng thái Online/Offline, Avatar và Tên hiển thị real-time. |
| `ERROR` | S ➔ C | Trả lỗi giao thức hoặc cảnh báo vượt ngưỡng **Rate Limiting** (`code: RATE_LIMITED`). |

### Cơ sở dữ liệu PostgreSQL ([database/init.sql](database/init.sql))
- `users`: Tài khoản khách hàng, 7 nhân viên cố định (cột `department IN ('PM','BA','DEV','QA')`), avatar `BYTEA` và `system_bot`.
- `customer_projects`: Dự án gắn cứng theo `customer_id` (tách biệt dữ liệu giữa các khách hàng).
- `chat_sessions`: Lưu phiên hỗ trợ (`department`, `project_name`, `bot_active`, `status`, `rating`).
- `messages`, `attachments`, `message_reactions`, `quick_replies`: Lịch sử hội thoại, tệp/ảnh/voice `BYTEA` ≤ 5MB, index `(session_id, id)` và unique index `(session_id, sender_id, client_msg_id)` chống trùng tin nhắn.
- `notifications`: Lưu thông báo bền vững cho nhân viên (kể cả khi đang Offline).

---

## 5. Cấu trúc thư mục

```text
.
├── backend/                  # ASP.NET Core 8 (Web API + WebSocket thuần)
│   ├── Controllers/          # Auth, Sessions, Projects, Notifications, Attachments, QuickReplies, Monitor, Health
│   ├── Data/                 # AppDbContext (EF Core + Npgsql), company_kb.md (dữ liệu Chatbot)
│   ├── Models/               # User, CustomerProject, ChatSession, Message, Attachment, Notification, ChatPacket, ApiDtos
│   ├── Services/             # ConnectionManager, ChatWebSocketHandler, RoundRobinAssignerService, HeartbeatMonitorService, AutoReplyBotService, JwtService
│   └── Program.cs            # Tự nạp .env, khởi tạo schema, auto-seeding, phục vụ Static Files & /ws
├── frontend/                 # React 18 + Vite + TailwindCSS
│   └── src/
│       ├── components/       # ConnectionStatusBar, NotificationBell, ChatMessageList, ChatComposer, NetworkLogPanel, ServerMonitorModal...
│       ├── context/          # ToastContext
│       ├── hooks/            # useLiveChat
│       ├── pages/            # LoginPage, CustomerChatPage, AgentDashboardPage
│       ├── services/         # api.js, wsClient.js (Heartbeat RTT, Reconnect, Outbox, Sync)
│       └── utils/            # departments.js, drafts.js, sound.js, theme.js
├── database/init.sql         # Script khởi tạo schema PostgreSQL (Idempotent)
├── scripts/ws_load_test.mjs  # Script kiểm thử chịu tải WebSocket (Node.js thuần)
├── Dockerfile                # Multi-stage build gộp React dist vào wwwroot .NET 8
├── docker-compose.yml        # Chạy local trọn bộ (App :8088 + PostgreSQL :5439)
└── render.yaml               # Render Blueprint deploy 1 nơi miễn phí
```

---

## 6. Tài khoản mẫu (tự động khởi tạo khi chạy)

Tất cả tài khoản mẫu dùng chung mật khẩu demo do nhóm quản lý *(không công khai trực tiếp trong tài liệu)*:

| Nhóm | Vai trò / Phòng ban | Tên đăng nhập | Ghi chú |
| :--- | :--- | :---: | :--- |
| **Nhân viên cố định** | Quản lý dự án (`PM`) | `pm1` | Báo giá, hợp đồng, tiến độ |
| **Nhân viên cố định** | Phân tích nghiệp vụ (`BA`) | `ba1` | Thêm/sửa tính năng, nghiệp vụ |
| **Nhân viên cố định** | Lập trình viên (`DEV`) | `dev1`, `dev2`, `dev3` | Hỗ trợ kỹ thuật, xoay vòng Round-Robin 3 người |
| **Nhân viên cố định** | Kiểm thử chất lượng (`QA`) | `qa1`, `qa2` | Báo lỗi/UAT, xoay vòng Round-Robin 2 người |
| **Khách hàng** | Khách hàng có sẵn dự án | `customer1` | Gắn sẵn 2 dự án (*Live Chat Support*, *GreenKitchen*) |
| **Khách hàng** | Khách hàng mới | `customer2` | Chưa có dự án nào (test tách biệt dữ liệu theo JWT) |

---

## 7. Hướng dẫn cài đặt & chạy dự án

### Bước 1: Clone mã nguồn & cấu hình `.env` *(Tùy chọn cho Groq AI)*
```powershell
git clone <link-repo-cua-ban>
cd DoAnLTMMT
```
Nếu muốn bật Chatbot AI bằng **Groq API**, tạo file `.env` tại thư mục gốc dự án (file này đã nằm trong `.gitignore`, không bị push lên Git):
```env
GROQ_API_KEY=gsk_your_api_key_here
GROQ_MODEL=openai/gpt-oss-20b
```
*(Nếu không tạo `.env` hoặc bỏ trống `GROQ_API_KEY`, hệ thống vẫn chạy bình thường bằng Chatbot Rule-based nội bộ).*

---

### Cách 1: Chạy trọn bộ bằng Docker Compose *(Khuyên dùng — 1 lệnh duy nhất)*
**Yêu cầu:** Đã cài và khởi động **Docker Desktop**.

```powershell
# Build image và chạy nền cả PostgreSQL (:5439) + App Backend/Frontend (:8088)
docker compose up -d --build
```

- **Truy cập ứng dụng Web:** `http://localhost:8088`
- **Kiểm tra log khởi động & trạng thái Groq API:**
  ```powershell
  docker compose logs -f app
  ```
  *(Thấy dòng `AutoReplyBot initialized — Groq API: ENABLED` là đã nhận key thành công).*
- **Kết nối PostgreSQL bằng pgAdmin/DBeaver (nếu cần):** `localhost:5439` (`db: livechat_db`, `user: postgres`, `pass: postgres_password`).
- **Dừng hệ thống:**
  ```powershell
  docker compose down
  ```
- **Lưu ý khi sửa code:** Chạy lại `docker compose up -d --build` để build lại image và khởi động lại container (dữ liệu PostgreSQL cũ vẫn được giữ nguyên).

---

### Cách 2: Chạy chế độ Dev *(tự hot-reload khi sửa code, không cần build lại Docker)*
**Yêu cầu:** Đã cài **.NET 8 SDK**, **Node.js 20+**, và **Docker Desktop** (chỉ dùng chạy PostgreSQL).

```powershell
# Terminal 1 - Chỉ chạy PostgreSQL qua Docker (chạy 1 lần)
docker compose up -d postgres

# Terminal 2 - Chạy Backend (.NET 8, cổng 5000, tự nạp .env và reload khi sửa C#)
dotnet watch --project backend/LiveChat.Api.csproj

# Terminal 3 - Chạy Frontend (React Vite, cổng 5173, tự cập nhật tức thì khi lưu file)
npm --prefix frontend install
npm --prefix frontend run dev
```
Truy cập ứng dụng tại `http://localhost:5173`.

---

## 8. Kiểm thử chịu tải WebSocket (Load Test) & Kết quả thực nghiệm

Khi ứng dụng đang chạy (ví dụ trên `http://localhost:8088`), chạy script kiểm thử chịu tải thuần Node.js (yêu cầu Node.js 22+):

```powershell
node scripts/ws_load_test.mjs --url=http://localhost:8088 --clients=30 --messages=3
```

**Kết quả đo thực tế trên môi trường Docker local (`30` kết nối WebSocket đồng thời):**

| Chỉ số đo lường | Kết quả thực tế |
| :--- | :--- |
| **Số kết nối WebSocket đồng thời** | `30 / 30` (thời gian mở: `146 ms`) |
| **Độ trễ PING/PONG (RTT)** | min `23 ms` · avg `25.2 ms` · p95 `27 ms` · max `29 ms` |
| **Tỉ lệ tin nhắn nhận `MSG_ACK`** | `90 / 90` (`100.0%`) |
| **Độ trễ xử lý & lưu DB (`MSG_ACK` p95)** | `463 ms` |
| **Thông lượng (Throughput)** | `84.2` tin nhắn / giây |
| **Chống trùng tin nhắn (Idempotency)** | Đạt (trả cùng `serverMsgId`, `0` bản ghi trùng) |
| **Bảo vệ chống Flood (Rate Limiting)** | Đạt — chặn chính xác `2 / 12` gói vượt ngưỡng `10 tin / 5s` |

---

## 9. Kịch bản kiểm thử nhanh khi demo bảo vệ

1. **Tách biệt dự án & Chatbot AI Guardrail:** Đăng nhập `customer1` (thấy 2 dự án) và `customer2` (chưa có dự án). Thử hỏi FAQ công ty và thử hỏi ngoài lề (*"giải bài tập toán 2x + 7 = 7"*) để kiểm tra Chatbot từ chối lịch sự.
2. **Phân công Round-Robin & Chuông Thông báo:** Mở 2 cửa sổ `dev1` và `dev2`. Bên khách mở phiên mới chọn **Dev** → `dev1` nhận thông báo Chuông + Toast; trong lúc `dev1` chưa nhắn, Bot vẫn trả lời khách; `dev1` bấm thông báo nhảy vào chat & nhắn tin đầu tiên → Bot tự dừng. Khách mở phiên thứ 2 chọn **Dev** → tự động phân công sang `dev2`.
3. **Mất kết nối, Outbox & Sync:** Bật **Log gói tin**, bấm **Giả lập rớt mạng** ở khách → gửi tin từ cả 2 phía → bấm **Kết nối lại mạng** để xem đồng bộ `SYNC_RESPONSE` và xả Outbox không trùng tin.
4. **RTT, Lưu lượng Bytes, Rate Limiting & Giám sát Server:** Kiểm tra chỉ số `ms` trên thanh WebSocket, thử gửi liên tiếp > 10 tin trong 5 giây để xem cảnh báo `RATE_LIMITED`, và mở **Giám sát Server** trên màn hình nhân viên để xem toàn bộ Socket, IP, RTT, Bytes nhận/gửi và bộ đếm gói bị chặn.

---

## 10. Hướng dẫn Deploy miễn phí trên Render

1. Push mã nguồn lên GitHub repository (đảm bảo không push file `.env`).
2. Đăng nhập [Render](https://render.com) → chọn **New +** → **Blueprint** → chọn repository.
3. Render tự đọc [render.yaml](render.yaml), tạo **Render PostgreSQL (Free)** và build **Docker Web Service** gộp Frontend + Backend tại `https://<app>.onrender.com`.
4. *(Tùy chọn)* Vào tab **Environment** của Web Service trên Render, thêm `GROQ_API_KEY` và `GROQ_MODEL=openai/gpt-oss-20b` để bật Chatbot AI.
