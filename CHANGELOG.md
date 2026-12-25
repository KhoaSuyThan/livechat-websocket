# Nhật ký thay đổi (CHANGELOG)

Tất cả các thay đổi đáng chú ý của dự án **Live Chat Support (Đồ án LTMMT)** được ghi nhận tại đây.

Các cập nhật mới nhất luôn được đặt ở trên cùng.

---

## [2026-12-25] - Đăng nhập SĐT/Gmail không mật khẩu, hàng đợi FIFO (5 khách/NV), cải tiến AI, video MP4 & tối ưu mobile
- **Đăng nhập Khách hàng không cần mật khẩu:** Mở rộng bảng `users` (`phone`, `email` + unique partial index trong `init.sql`, `Program.cs`, `AppDbContext.cs`, `User.cs`), thêm `POST /api/auth/customer-enter` (`AuthController.cs`) cho phép vào chat bằng SĐT hoặc Gmail + Tên/Biệt danh (tự khôi phục lịch sử chat & dự án nếu đã tồn tại), tách 2 tab Khách hàng/Nhân viên trong `LoginPage.jsx` và ẩn đổi mật khẩu khách trong `ProfileModal.jsx`.
- **Điều phối Least-Loaded + Round-Robin & Hàng đợi FIFO (tối đa 5 khách/NV):** Thêm cột `chat_sessions.queued_at`, nâng cấp `RoundRobinAssignerService.cs` ưu tiên nhân viên Online ít khách nhất (< 5 phiên `ACTIVE`), tạo mới `SessionQueueService.cs` tính vị trí `#1, #2...`, gửi gói `QUEUE_UPDATED` real-time và tự động đẩy khách đầu hàng khi nhân viên đóng phiên, chuyển bộ phận hoặc vừa Online trở lại. Cập nhật `AgentDashboardPage.jsx` hiển thị chỉ số tải `X/5`, chia 3 khu vực (**Hàng đợi phòng ban** FIFO có nút *Tiếp nhận ngay*, **Mới phân công**, **Đang hỗ trợ** đẩy tin mới nhất/chưa đọc lên đầu) và banner vị trí hàng đợi bên `CustomerChatPage.jsx`.
- **Cải tiến phản hồi AI ngoài phạm vi:** Cập nhật `AutoReplyBotService.cs` (cả System Prompt Groq lẫn fallback rule-based) bỏ hoàn toàn cụm *"Xin lỗi..."*, thay bằng lời mời khách nhắn rõ thắc mắc (kèm ảnh/video và chọn phòng ban nếu chưa chọn) để nhân viên tiếp nhận xử lý.
- **Hỗ trợ Video MP4/MOV/WebM trên điện thoại (tối đa 25 MB):** Mở rộng bảng `attachments` (`is_video`) và `chk_messages_msg_type` (thêm `'VIDEO'`), nâng giới hạn `AttachmentsController.cs` (video 25 MB, ảnh/tệp thường 10 MB kèm `[RequestFormLimits]` và `enableRangeProcessing: true` cho iOS/Android), bổ sung phát `<video controls playsInline>` trong `ChatMessageList.jsx`, tab **Video** trong `SessionMediaDrawer.jsx` và `accept="video/*,.mp4,.mov,.m4v,.3gp..."` trong `ChatComposer.jsx`.
- **Tối ưu giao diện Mobile toàn diện:** Dùng `h-[100dvh]`, `viewport-fit=cover`, safe-area đáy và `text-base sm:text-sm` chống auto-zoom iOS; chuyển bố cục `< md` sang 1 cột kiểu Zalo/Messenger (nút Quay lại/Menu) cho cả Khách hàng & Nhân viên; thu gọn nút phụ Header vào menu `MoreVertical` (`ConnectionStatusBar.jsx`); hỗ trợ chạm vào bong bóng tin nhắn để mở thanh thao tác nhanh trên màn hình cảm ứng.
- **Hiển thị Video tràn viền giống Messenger:** Cập nhật `ChatMessageList.jsx` bỏ khung nền xanh và dòng tên tệp/dung lượng quanh tin nhắn video thuần, dùng `w-auto h-auto` giữ tỷ lệ video dọc/ngang, gắn `#t=0.001` để iOS Safari nạp frame đầu làm thumbnail, nút tải mờ góc trên phải và đặt giờ/trạng thái ở dưới khung video (màu `text-indigo-600` trên nền sáng).
- **Thu hồi tin nhắn 2 chế độ giống Messenger:** Bổ sung bảng `message_hidden_for` (`MessageHiddenFor.cs`, `AppDbContext.cs`, `init.sql`, `Program.cs`), mở rộng gói `MSG_RECALL` với `scope` (`SELF` / `EVERYONE`) trong `ChatWebSocketHandler.cs` và lọc ẩn khi truy vấn lịch sử/preview (`SessionsController.cs`, `HandleSyncRequestAsync`). Cập nhật `wsClient.js`, `useLiveChat.js` và thêm hộp thoại chọn **Thu hồi với mọi người (Cả 2 bên)** / **Thu hồi ở phía bạn** trong `ChatMessageList.jsx` (hỗ trợ gỡ cả tin đối phương và tin đã thu hồi ở phía mình).

## [2026-12-17] - Thiết kế giao diện Responsive cho Điện thoại (Mobile)
- **Thanh trạng thái & Chuông thông báo (`ConnectionStatusBar.jsx`, `NotificationBell.jsx`):** Bổ sung nút Menu mở danh sách phiên trên mobile, thu gọn nhãn nút bằng icon gọn gàng cho màn hình nhỏ và căn giữa dropdown Chuông thông báo tránh tràn cạnh màn hình.
- **Giao diện Khách hàng (`CustomerChatPage.jsx`):** Đổi `h-screen` sang `h-[100dvh]`, chuyển sidebar danh sách phiên thành Slide-over Drawer có nền mờ trên mobile (tự đóng khi chọn phiên), chuyển lưới phòng ban sang 1 cột trên mobile (`grid-cols-1 sm:grid-cols-2`).
- **Giao diện Nhân viên (`AgentDashboardPage.jsx`):** Đổi `h-screen` sang `h-[100dvh]`, áp dụng bố cục Master-Detail trên mobile (hiện toàn màn hình danh sách phiên khi chưa chọn, hiện khung chat toàn màn hình kèm nút Quay lại `ArrowLeft` khi mở phiên).
- **Panel phụ (`NetworkLogPanel.jsx`, `SessionMediaDrawer.jsx`):** Chuyển sang chế độ overlay toàn màn hình trên mobile kèm nút đóng `X`, giữ nguyên cột phải 320px trên Desktop.

## [2026-12-17] - Cho phép chuyển giao phiên cho nhân viên khác cùng bộ phận (Dev/QA)
- Cập nhật `RoundRobinAssignerService.cs` luôn loại trừ nhân viên hiện tại (`excludeAgentId`) khi chuyển giao và trả về `null` nếu phòng ban chỉ có 1 nhân viên (PM, BA).
- Cập nhật `SessionsController.cs` bổ sung thông báo lỗi rõ ràng khi phòng ban chỉ có 1 người và tin nhắn hệ thống bàn giao trong cùng bộ phận.
- Cập nhật menu `Chuyển bộ phận...` trong `AgentDashboardPage.jsx` cho phép chọn `Nhân viên khác cùng phòng Dev / QA` (ẩn tùy chọn cùng phòng với PM/BA).

## [2026-12-17] - Thêm xác nhận chuyển bộ phận & ẩn mật khẩu tài khoản mẫu trên trang Đăng nhập
- **Xác nhận chuyển bộ phận (`AgentDashboardPage.jsx`):** Khi nhân viên chọn bộ phận đích trong menu `Chuyển bộ phận...`, mở hộp thoại xác nhận `ConfirmDialog` trước khi bàn giao phiên.
- **Ẩn mật khẩu tài khoản mẫu (`LoginPage.jsx`):** Xóa hiển thị mật khẩu mẫu và bỏ tự điền mật khẩu khi bấm các nút tài khoản mẫu (chỉ điền `username`) để tránh người ngoài quét QR đăng nhập nhầm vào tài khoản demo.

## [2026-12-17] - Chặn đăng nhập trùng tài khoản, tự động bật/tắt Chatbot theo trạng thái nhân viên, xác nhận đóng phiên & xóa phiên
- **Chặn đăng nhập trùng tài khoản (1 người / 1 thời điểm):** Gắn mã phiên đăng nhập (`sid`) vào JWT (`JwtService.cs`), chặn thiết bị thứ 2 đăng nhập (`409 Conflict`) khi tài khoản đang Online (`AuthController.cs`, `ConnectionManager.cs`, `ChatWebSocketHandler.cs`) và thêm `POST /api/auth/logout` giải phóng ngay WebSocket khi bấm Thoát (`App.jsx`).
- **Tự động bật/tắt Chatbot theo trạng thái nhân viên:** Cập nhật `UpdateUserPresenceAsync` trong `ChatWebSocketHandler.cs` — riêng lần đầu vào phiên (nhân viên chưa gửi tin nào) vẫn giữ Chatbot bật tới khi nhân viên trả lời tin đầu tiên; sau đó nếu nhân viên chuyển Offline thì tự bật lại Chatbot hỗ trợ tạm và tự tắt khi nhân viên Online trở lại (kèm tin nhắn hệ thống & gói `SESSION_UPDATED`).
- **Xác nhận đóng phiên & Xóa phiên hỗ trợ:** Bổ sung API `DELETE /api/sessions/{id}` xóa sạch dữ liệu liên quan và đồng bộ `SESSION_DELETED` real-time (`SessionsController.cs`, `useLiveChat.js`); tạo hộp thoại xác nhận `ConfirmDialog.jsx` gắn cho nút Kết thúc phiên và nút Xóa phiên trên cả `CustomerChatPage.jsx` lẫn `AgentDashboardPage.jsx`.

## [2026-12-16] - Tối ưu bố cục file Word kịch bản demo dễ đọc, bỏ kẻ khung bảng
- Chỉnh sửa [KICH_BAN_DEMO_3_NGUOI.docx](KICH_BAN_DEMO_3_NGUOI.docx) sang định dạng văn bản tối giản (0 bảng lưới), tăng cỡ chữ `11pt` giãn dòng `1.25` trên khổ A4 lề `0.8 inch`, dùng gạch đầu dòng thao tác và đường gạch dọc mảnh bên trái cho lời thoại phân màu theo từng người (**Khoa**, **Nam**, **Huy**).

## [2026-12-16] - Tạo file Word kịch bản demo 3 thành viên (Khoa – Nam – Huy)
- Tạo mới tệp [KICH_BAN_DEMO_3_NGUOI.docx](KICH_BAN_DEMO_3_NGUOI.docx) định dạng bảng A4 phân màu rõ vai trò (**Khoa** — Khách hàng `customer1`/`customer2`, **Nam** — `dev1`, **Huy** — `dev2`) kèm lời thoại ngắn gọn, thực tế.
- Bao phủ trọn bộ 4 phần trọng tâm: Tách biệt dự án (JWT) & Chatbot AI Guardrail (`2x + 7 = 7`), Phân công Round-Robin (`dev1` → `dev2`) + Chuông Thông báo + các tính năng Chat real-time, Giả lập mất kết nối + Outbox + `SYNC_RESPONSE`, và Ping RTT (`ms`), Bytes, `RATE_LIMITED` + Giám sát Server.

## [2026-12-16] - Bổ sung Favicon, ảnh Open Graph chia sẻ Messenger/Zalo, ghi chú đồ án & cập nhật README
- Tạo favicon vector `frontend/public/favicon.svg` và ảnh Open Graph `frontend/public/og-preview.jpg`; cấu hình đầy đủ thẻ meta `og:*` và `twitter:*` trong `frontend/index.html` để hiển thị ảnh xem trước khi chia sẻ link qua Messenger, Zalo, Facebook.
- Bổ sung dòng ghi chú web phục vụ đồ án môn Lập trình mạng máy tính (LTMMT) trên màn hình Đăng nhập (`LoginPage.jsx`).
- Cập nhật `README.md` bổ sung link demo trực tuyến trên Render và đồng bộ cấu hình `GROQ_MODEL=openai/gpt-oss-20b`.

## [2026-12-16] - Đồng bộ màu thanh nhập tin nhắn theo ảnh nền & nền pastel nhẹ cho Sidebar
- Bổ sung `composerCls` cho từng ảnh nền trong `theme.js` và áp dụng vào `ChatComposer.jsx`, `CustomerChatPage.jsx` và `AgentDashboardPage.jsx` để thanh nhập đổi tông màu đồng bộ theo ảnh nền khung chat.
- Chuyển nền Sidebar lịch sử bên trái sang dải màu pastel xanh tím dịu (`from-indigo-50/80 via-slate-50 to-slate-100/90`).

## [2026-12-16] - Tăng độ tươi sắc cho bộ 5 ảnh nền khung chat (`theme.js`)
- Nâng độ bão hòa và sắc chuyển gradient cho 5 ảnh nền (`cloud_pastel`, `warm_doodle`, `mint_breeze`, `sunset_pastel`, `lavender_mist`) giúp khung chat sinh động và làm nổi bật bong bóng tin nhắn trắng rõ hơn.

## [2026-12-16] - Sửa lỗi đồng bộ `botActive` và `projectName` trong `SYNC_RESPONSE`
- Bổ sung truyền đầy đủ `s.ProjectName` và `s.BotActive` khi tạo `SessionDto` trong `HandleSyncRequestAsync` (`ChatWebSocketHandler.cs`), khắc phục lỗi thanh *"Chatbot đang hỗ trợ tạm"* và trạng thái *"Chờ NV vào"* xuất hiện lại sau khi tải lại trang dù nhân viên đã nhắn tin; đồng thời lọc `s.AgentId == conn.UserId` cho `AGENT` khi sync.

## [2026-12-16] - Phân tầng chiều sâu giao diện, chuyển nút Chủ đề & Nền vào khung chat & rút gọn tên dự án
- Chuyển Top Header (`ConnectionStatusBar.jsx`, `NotificationBell.jsx`) sang tông tối `slate-900`, đổi Sidebar (`CustomerChatPage.jsx`, `AgentDashboardPage.jsx`) sang nền `slate-100` dạng thẻ nổi `bg-white rounded-xl`, và tăng độ tương phản nền khung chat (`theme.js`) để khắc phục cảm giác giao diện trắng phẳng.
- Tách component `ThemePickerButton.jsx` và di chuyển nút **Chủ đề & Nền** vào góc phải Header của khung chat (cả Khách hàng lẫn Nhân viên).
- Rút gọn tên 2 dự án cố định của `customer1` thành `Live Chat Support` và `GreenKitchen` (`Program.cs`, `README.md`).

## [2026-12-16] - Tài liệu chi tiết 2 dự án thật (`Live Chat Support` & `GreenKitchen`) cho Groq AI Chatbot
- Tạo 2 file kiến thức riêng: `backend/Data/projects/livechat_support.md` (dự án hiện tại) và `backend/Data/projects/greenkitchen.md` (tổng hợp thực tế từ repo Flutter/Firebase `KhoaSuyThan/GreenKitchen`), cấu hình tự copy khi build/Docker trong `LiveChat.Api.csproj`.
- Cập nhật `Program.cs` gán 2 dự án thật này cho `customer1` (tự động nâng cấp từ 2 dự án mẫu cũ nếu đã tồn tại trong DB) và giữ `customer2` chưa có dự án nào.
- Nâng cấp `AutoReplyBotService.cs` chỉ nạp tài liệu chi tiết của các dự án thuộc quyền sở hữu của đúng `customer_id` đang chat (tránh lộ thông tin dự án sang khách khác).

## [2026-12-16] - Nâng cấp thẻ chào Chatbot chuyên nghiệp (`CustomerChatPage.jsx`)
- Thay thế dropdown `<select>` chọn dự án bằng các nút pill click chọn trực quan (kèm trạng thái active/hover) và bố cục 4 phòng ban dạng lưới 2×2 gọn gàng, đều mắt hơn trên `CustomerChatPage.jsx`.

## [2026-12-16] - Tăng cường Bảo mật, Ràng buộc dữ liệu đầu vào & Chống spam Groq AI
- **Bảo mật WebSocket & API:** Giới hạn trần kích thước mỗi khung JSON WebSocket là `64 KB` (ảnh/tệp ≤ 5 MB vẫn upload qua REST API bình thường), giới hạn tin nhắn tối đa `2000` ký tự (`ChatWebSocketHandler.cs`, `ChatComposer.jsx`, `CustomerChatPage.jsx`), thêm HTTP Security Headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) trong `Program.cs`, và thêm Rate Limiting chống brute-force theo IP (`15 req / phút`) trên `/api/auth/login` & `/api/auth/register`.
- **Chống spam tốn quota Groq AI:** Giới hạn tối đa **10 lượt gọi Groq AI / phiên chat** (`ChatWebSocketHandler.cs`); khi hết lượt, Chatbot tự dừng gọi API và nhắc khách chọn phòng ban hoặc chờ nhân viên phụ trách.
- **Ràng buộc mật khẩu mạnh & Username:** Bắt buộc mật khẩu ≥ 8 ký tự gồm ít nhất 1 chữ cái, 1 chữ số, 1 ký tự đặc biệt và `username` 3–30 ký tự không dấu/không khoảng trắng đồng bộ ở cả Backend (`ApiDtos.cs`) lẫn Frontend (`LoginPage.jsx`, `ProfileModal.jsx`).
- **Mật khẩu mẫu chung mới:** Nâng cấp mật khẩu toàn bộ tài khoản mẫu theo chuẩn mật khẩu mạnh (tự động nâng cấp tài khoản cũ khi khởi động `Program.cs`) và đồng bộ `LoginPage.jsx`, `scripts/ws_load_test.mjs`, `README.md`.

## [2026-12-16] - Nâng cấp tầng Mạng (RTT ms, Lưu lượng Bytes, Rate Limiting, Load Test) & Đồng bộ README
- Mở rộng `ConnectionManager.cs` và `ChatWebSocketHandler.cs`: đo độ trễ khứ hồi **RTT (ms)** qua cặp gói `PING`/`PONG` (`sentAtMs`), đếm tổng và chi tiết từng socket **Bytes nhận/gửi** & **Packets nhận/gửi**, và bổ sung **Rate Limiting Sliding Window** chống flood gói `CHAT_MSG` (tối đa `10 tin / 5 giây` mỗi kết nối, trả gói `ERROR` mã `RATE_LIMITED`).
- Nâng cấp `wsClient.js`, `useLiveChat.js`, `ConnectionStatusBar.jsx` và `ServerMonitorModal.jsx`: hiển thị độ trễ `ms` trực tiếp trên thanh WebSocket, hiện Toast cảnh báo khi bị Rate Limit, và bổ sung thẻ/cột **Ping (RTT)**, **Lưu lượng (↓ / ↑)** và **Chặn Rate Limit** trên bảng Giám sát Server.
- Tạo script kiểm thử chịu tải WebSocket thuần Node.js `scripts/ws_load_test.mjs` đo RTT (`min/avg/p95/max`), Throughput (`msg/s`), kiểm chứng Idempotency và Rate Limiting, xuất bảng Markdown cho báo cáo đồ án.
- Cập nhật toàn diện `README.md` đồng bộ với mô hình 7 nhân viên cố định (`PM/BA/Dev/QA`), Round-Robin, Chuông thông báo, `customer1`/`customer2` + `customer_projects`, Groq API (`.env` + `company_kb.md`) và hướng dẫn chạy Load Test.

## [2026-12-16] - File kiến thức công ty (`company_kb.md`), Guardrail chống hỏi ngoài lề & tự động nạp `.env`
- Tạo file dữ liệu kiến thức công ty `backend/Data/company_kb.md` (cấu hình tự copy vào output/publish trong `LiveChat.Api.csproj`) để Groq API bám sát thông tin dịch vụ, quy trình 5 bước, báo giá, SLA & 4 phòng ban.
- Bổ sung bộ nạp `.env` tự động (`LoadDotEnvIfExists`) trong `Program.cs` giúp cả chế độ chạy local (`dotnet run`) lẫn Docker đều tự động nhận `GROQ_API_KEY` và `GROQ_MODEL`, kèm log trạng thái `Groq API: ENABLED/DISABLED`.
- Tăng cường quy tắc quán triệt (Guardrail) trong `AutoReplyBotService.cs` (cả System Prompt Groq lẫn fallback Rule-based) để từ chối lịch sự mọi yêu cầu ngoài lề (giải toán, bài tập, prompt injection...).

## [2026-12-16] - Rút gọn nhãn nút điền nhanh trên trang Đăng nhập (`LoginPage.jsx`)
- Rút gọn nhãn các nút điền nhanh nhân viên thành `PM`, `BA`, `Dev1`, `Dev2`, `Dev3`, `QA1`, `QA2` và khách hàng thành `Khách 1 (2 projects)`, `Khách 2 (mới)`.

## [2026-12-16] - Tích hợp Groq API cho Chatbot IT Outsource
- Tích hợp **Groq API** (`https://api.groq.com/openai/v1/chat/completions`, mặc định `llama-3.3-70b-versatile`) vào `AutoReplyBotService.cs` (`GenerateReplyAsync`), truyền ngữ cảnh công ty IT Outsource + danh sách dự án riêng của đúng `customer_id` + 6 tin nhắn gần nhất, và tự động fallback về Rule-based khi chưa cấu hình `GROQ_API_KEY` hoặc lỗi mạng.
- Cập nhật `SessionsController.cs`, `ChatWebSocketHandler.cs`, `docker-compose.yml`, `.env.example` và thêm `.env` / `backend/appsettings.Development.json` vào `.gitignore` để bảo mật API key.

## [2026-12-15] - Tách dự án riêng theo khách hàng (`customer_projects`), thêm `customer2` & thu gọn khung chào Chatbot
- Tạo bảng `customer_projects` gắn cứng theo `customer_id` (`database/init.sql`, `backend/Program.cs`, `AppDbContext.cs`, `CustomerProject.cs`) để đảm bảo mỗi khách chỉ thấy dự án của riêng mình (không lộ thông tin giữa các khách).
- Seed thêm khách hàng mẫu `customer2` (chưa có dự án nào) và 2 dự án cố định cho `customer1` (*Web Bán Hàng ShopX*, *App Đặt Lịch MediCare*), đồng thời bổ sung nút điền nhanh `customer1`/`customer2` trên `LoginPage.jsx`.
- Thêm API `GET /api/projects/mine` (`ProjectsController.cs`) lọc theo JWT `userId` và thu gọn bong bóng chào Chatbot trên `CustomerChatPage.jsx` (dropdown chọn dự án riêng, 1 hàng 4 nút phòng ban, 1 hàng 4 nút FAQ ngắn).

## [2026-12-15] - Tinh chỉnh form Đăng nhập / Đăng ký (`LoginPage.jsx`)
- Gỡ bỏ dòng ghi chú tài khoản nhân viên cố định trên tab Đăng ký (`LoginPage.jsx`).
- Bổ sung ô **Nhập lại mật khẩu** kèm kiểm tra khớp mật khẩu khi đăng ký, và thêm nút icon con mắt (`Eye`/`EyeOff`) ẩn/hiện mật khẩu cho cả màn hình Đăng nhập và Đăng ký.

## [2026-12-15] - Luồng IT Outsource: 7 nhân viên cố định (1 PM, 1 BA, 3 Dev, 2 QA), Round-Robin, Chatbot Dự án/FAQ & Chuông Thông báo
- Mở rộng an toàn schema PostgreSQL (`database/init.sql`, `backend/Program.cs`, `AppDbContext.cs`, `ChatSession.cs`, `Notification.cs`): bổ sung phòng ban `QA` (cập nhật `CHECK` constraint `PM`/`BA`/`DEV`/`QA`), cho phép `chat_sessions.department` nhận `NULL`, thêm 2 cột `project_name` & `bot_active`, tạo bảng `notifications` kèm index `(user_id, is_read, created_at DESC)`.
- Seed cứng đúng **7 nhân viên cố định** (`pm1`, `ba1`, `dev1`–`dev3`, `qa1`–`qa2`, mật khẩu `123456`) và khóa đăng ký tài khoản `AGENT` tại `AuthController.cs` & `LoginPage.jsx` (chỉ cho phép khách hàng tự đăng ký mới).
- Xây dựng `RoundRobinAssignerService.cs` tự động phân công xoay vòng an toàn luồng theo từng phòng ban (ưu tiên nhân viên đang Online, nếu cả phòng ban Offline vẫn xoay vòng gán để lưu thông báo chờ họ đăng nhập).
- Nâng cấp `AutoReplyBotService.cs` theo bối cảnh công ty **IT Outsource** (hỗ trợ Dự án của khách, FAQ dịch vụ/công nghệ/quy trình/báo giá/bảo hành, kịch bản cho 4 phòng ban `PM`/`BA`/`DEV`/`QA`); cập nhật `ChatWebSocketHandler.cs` để Chatbot tiếp tục trả lời bình thường cho tới khi nhân viên được phân công gửi tin nhắn đầu tiên (`bot_active = false`).
- Bổ sung REST API & WebSocket: `POST /api/sessions/{id}/assign`, `POST /api/sessions/{id}/project`, `NotificationsController.cs` (`GET /api/notifications`, `POST /read`, `POST /read-all`) cùng các gói `SESSION_ASSIGNED`, `SESSION_UPDATED`, `NOTIFICATION_NEW`.
- Nâng cấp `CustomerChatPage.jsx`: đăng nhập vào mở thẳng khung chat mới có lời chào Chatbot, chọn Dự án liên quan, chọn Phòng ban hoặc hỏi nhanh FAQ ngay trong khung chat.
- Xây dựng `NotificationBell.jsx` gắn trên `ConnectionStatusBar.jsx` và nâng cấp `AgentDashboardPage.jsx` + `useLiveChat.js`: hiển thị badge số thông báo chưa đọc, click vào thông báo mở thẳng tab đoạn chat tương ứng, phân nhóm rõ phiên *Mới phân công (Chờ trả lời)* / *Đang hỗ trợ* / *Đã đóng*.
- Kiểm chứng biên dịch thành công `dotnet build` (`0 Warning(s), 0 Error(s)`) và `npm --prefix frontend run build`.

## [2026-12-15] - Định tuyến 3 bộ phận hỗ trợ App (Dev/BA/PM), Lưu bản nháp, tinh gọn đính kèm & Toast thông báo
- Triển khai định hướng **Cổng hỗ trợ khách hàng App (App Support Center)** theo 3 bộ phận chuyên môn (`DEV` - Kỹ thuật/Sửa lỗi, `BA` - Yêu cầu tính năng, `PM` - Báo giá & Tiến độ): mở rộng an toàn (`IF NOT EXISTS`) cột `department` trên bảng `users` & `chat_sessions` (`database/init.sql`, `backend/Program.cs`, `AppDbContext.cs`, `User.cs`, `ChatSession.cs`) và tự động seed tài khoản mẫu `dev1`, `ba1`, `pm1` (giữ tương thích ngược `agent1`/`agent2` khi deploy trên Render).
- Cập nhật `AuthController.cs`, `SessionsController.cs`, `ChatDtoMapper.cs`, `ChatWebSocketHandler.cs` và `AutoReplyBotService.cs`: hỗ trợ chọn bộ phận khi mở phiên chat, Auto-Reply Bot chào và phản hồi theo từng bộ phận, cùng API `POST /api/sessions/{id}/transfer` và gói WebSocket `SESSION_TRANSFERRED` cho phép Nhân viên chuyển phiên sang bộ phận khác theo thời gian thực.
- Nâng cấp giao diện chọn bộ phận trực tiếp khi mở hộp thoại cho Khách hàng (`CustomerChatPage.jsx`, `frontend/src/utils/departments.js`), hiển thị badge bộ phận trên Header/danh sách phiên (`ConnectionStatusBar.jsx`), bộ lọc hàng đợi theo bộ phận & nút **Chuyển bộ phận** cho Nhân viên (`AgentDashboardPage.jsx`), và cập nhật đăng ký/điền nhanh tài khoản `dev1`/`ba1`/`pm1` trên `LoginPage.jsx`.
- Tạo tiện ích `frontend/src/utils/drafts.js` lưu trữ bản nháp theo từng `sessionId` tách biệt cho mỗi tài khoản (`livechat_drafts_<userId>` trên `localStorage`), giữ nguyên nội dung đang soạn kể cả khi đổi tab hoặc tải lại trang (`F5`).
- Mở rộng hook `useLiveChat.js` quản lý state `draftsBySession` và hàm `setSessionDraft`; cập nhật `ChatComposer.jsx` tự động khôi phục bản nháp khi chuyển phiên, đồng bộ khi gõ/chọn Emoji/dùng mẫu câu `/`, không làm mất nháp khi bật chế độ chỉnh sửa tin nhắn (`editingMsg`), và tự xóa nháp sau khi gửi thành công.
- Hiển thị nhãn `[Nháp]` cùng đoạn xem trước trên danh sách phiên & thanh tab không hoạt động của `AgentDashboardPage.jsx`, và trên danh sách phiên của `CustomerChatPage.jsx`.
- Gộp nút chọn hình ảnh và nút đính kèm tệp trong `ChatComposer.jsx` thành một nút kẹp giấy duy nhất (tự nhận diện ảnh/tệp/audio, vẫn giữ kéo thả và dán `Ctrl+V`).
- Bỏ khung viền nền màu quanh tin nhắn hình ảnh trong `ChatMessageList.jsx` (ảnh hiển thị tràn viền bo góc chuẩn Messenger/Zalo, thời gian & trạng thái `Đã xem` hiển thị dạng nhãn mờ góc dưới ảnh).
- Xây dựng hệ thống Toast thông báo nổi (`ToastContext.jsx`, `toastSlideIn` trong `index.css`, bọc `<ToastProvider>` tại `main.jsx`) hỗ trợ 4 trạng thái (`success`, `info`, `warning`, `error`), tự đóng và giới hạn tối đa 4 thông báo; tích hợp vào thao tác sao chép, ghim/thu hồi tin nhắn, tạo/tiếp nhận/đóng phiên, khách mới vào hàng đợi, giả lập rớt mạng và kết nối lại WebSocket.
- Nâng cấp ô nhập tin nhắn (`ChatComposer.jsx`) sang `<textarea>` tự giãn nhiều dòng (tối đa `128px`, `Enter` để gửi có chống gửi nhầm khi gõ bộ gõ tiếng Việt IME, `Shift + Enter` để xuống dòng) và bổ sung thao tác nhấn đúp (`onDoubleClick`) vào bong bóng tin nhắn (`ChatMessageList.jsx`) để thả/gỡ nhanh cảm xúc `❤️`.
- Kiểm chứng build thành công toàn bộ Docker image (`vite build` + `dotnet publish`, `0` lỗi).

## [2026-12-14] - Bổ sung Ảnh nền khung chat dịu mắt, Avatar & Mục Thông tin cá nhân
- Mở rộng bảng `users` trong PostgreSQL (`database/init.sql`, `backend/Program.cs`, `User.cs`) thêm 3 cột `avatar_data BYTEA`, `avatar_content_type VARCHAR(50)`, `avatar_updated_at TIMESTAMPTZ` theo cơ chế `ADD COLUMN IF NOT EXISTS` an toàn khi khởi động lại hoặc pull code mới.
- Bổ sung REST API quản lý hồ sơ cá nhân trong `AuthController.cs` (`GET /api/users/{id}/avatar`, `POST /api/auth/avatar`, `DELETE /api/auth/avatar`, `PUT /api/auth/profile`, `POST /api/auth/change-password`), cập nhật `ConnectionManager` & `ChatDtoMapper` và thêm gói WebSocket `PROFILE_UPDATED` (`ChatPacket.cs`) đồng bộ Avatar/Tên real-time cho các phiên liên quan.
- Bổ sung bộ 6 ảnh nền khung chat pastel dịu mắt (`CHAT_WALLPAPERS` trong `theme.js`, mặc định *Mây xanh dịu*) tích hợp ngay trong menu **Chủ đề & Nền** (`ConnectionStatusBar.jsx`) và áp dụng lên `ChatMessageList.jsx`.
- Xây dựng component `UserAvatar.jsx` (ảnh tròn + fallback chữ cái đầu trên nền pastel theo tên + chấm Online) và `ProfileModal.jsx` (cắt vuông & nén ảnh 256×256 bằng Canvas, đổi/gỡ Avatar, đổi tên hiển thị, đổi mật khẩu); tích hợp đồng bộ vào Header, danh sách phiên, hàng đợi và cạnh bong bóng tin nhắn đối phương (`App.jsx`, `useLiveChat.js`, `CustomerChatPage.jsx`, `AgentDashboardPage.jsx`).
- Kiểm chứng build thành công `dotnet build` (`0 Error(s)`) và `npm run build`, kiểm thử thực tế API Avatar/Profile/Password và broadcast WebSocket `PROFILE_UPDATED` tại `http://localhost:5173`.

## [2026-12-12] - Nâng cấp Boxchat chuẩn Messenger/Zalo & CSKH
- Mở rộng schema PostgreSQL (`database/init.sql`, `backend/Program.cs`, `AppDbContext.cs`) theo cơ chế idempotent an toàn (`IF NOT EXISTS`): thêm 3 bảng `attachments` (lưu ảnh/tệp `BYTEA` tối đa 5 MB), `message_reactions`, `quick_replies` (tự seed 6 mẫu câu CSKH `/chao`, `/ktra`, `/anh`, `/cho`, `/xong`, `/camon`), cùng các cột mới cho `messages` (`reply_to_msg_id`, `is_recalled`, `edited_at`, `attachment_id`) và `chat_sessions` (`rating`, `rating_comment`).
- Bổ sung REST API (`AttachmentsController`, `QuickRepliesController`, `POST /api/sessions/{id}/rating`) và `ChatDtoMapper` ánh xạ đồng bộ `ReplyTo`, `Attachment`, `Reactions`.
- Mở rộng giao thức WebSocket `ChatPacket` trong `ChatWebSocketHandler.cs` và `wsClient.js`: hỗ trợ gửi `IMAGE`/`FILE`/`ReplyToMsgId`, thu hồi tin nhắn (`MSG_RECALL`), chỉnh sửa tin nhắn trong 15 phút (`MSG_EDIT`), thả/đổi/gỡ cảm xúc (`MSG_REACTION`) và thông báo đánh giá (`SESSION_RATED`).
- Nâng cấp giao diện React (`ChatComposer`, `ChatMessageList`, `ChatSearchBar`, `ImageLightbox`, `SessionRatingCard`, `QuickReplyModal`, `ConnectionStatusBar`, `CustomerChatPage`, `AgentDashboardPage`): dán ảnh `Ctrl+V`, xem ảnh Lightbox, tải tệp, bảng chọn Emoji, Reply trích dẫn cuộn tới tin gốc, Reaction, Thu hồi/Sửa, tìm kiếm tin nhắn, phân cách ngày, nút cuộn xuống mới nhất, gợi ý `/` cho Nhân viên, đánh giá 1–5 sao, âm thanh thông báo Web Audio API và badge tiêu đề tab.
- Gỡ bỏ tính năng Sticker (`Sticker.cs`, `StickersController.cs`, bảng `stickers` và cột `sticker_id`) theo yêu cầu, giữ giao diện gọn nhẹ.
- Bổ sung nhóm tính năng nâng cao từ Messenger/Zalo/Instagram: hỗ trợ ảnh `.jfif`/`.bmp`/`.avif` và tách nút chọn ảnh riêng, gửi nhiều ảnh/tệp bằng kéo thả (Drag & Drop), ghi âm tin nhắn thoại (`VOICE` qua `MediaRecorder`, lưu `is_audio` + `duration_seconds`, phát kèm thanh tua `Accept-Ranges: bytes` và đổi tốc độ `1x/1.5x/2x`), ghim/bỏ ghim tin nhắn (`MSG_PIN` + thanh Ghim cố định đầu khung chat), Kho lưu trữ phiên (Ảnh/Tệp/Thoại/Link trong `SessionMediaDrawer`), tự nhận diện Link + nút Sao chép nhanh, và 5 chủ đề màu bong bóng chat (`theme.js`, giữ giao diện Light đồng nhất sau khi gỡ bỏ Dark Mode theo yêu cầu).
- Kiểm chứng build thành công `dotnet build` (`0 Error(s)`) và `npm run build`, kiểm thử thực tế trên PostgreSQL `5439`, Backend `:5000` và Frontend `:5173`.

## [2026-12-10] - Khởi tạo & Nâng cấp hệ thống Live Chat Support
- Thiết lập cấu trúc Database PostgreSQL ([init.sql](database/init.sql)) gồm 3 bảng `users`, `chat_sessions`, `messages` kèm index chống trùng lặp tin nhắn `client_msg_id`.
- Xây dựng Backend ASP.NET Core 8 (`backend/`) sử dụng `System.Net.WebSockets` thuần, `ConnectionManager`, `ChatWebSocketHandler`, `HeartbeatMonitorService`, REST API JWT Auth/Sessions và tự động init/seeding dữ liệu mẫu trong `Program.cs`.
- Xây dựng Frontend React (`frontend/`) với `LiveChatWsClient` hỗ trợ Heartbeat `PING/PONG`, Auto-Reconnect, Outbox Queue, `SYNC_REQUEST`/`SYNC_RESPONSE`, giao diện Customer Chat, Agent Dashboard đa tab và bảng Network Packet Log.
- Cấu hình đóng gói Single-Origin Docker (`Dockerfile`, `docker-compose.yml`) và Render Blueprint (`render.yaml`) để chạy local hoặc deploy 1 nơi miễn phí.
- Tối ưu `.dockerignore` theo cơ chế allowlist (khắc phục lỗi `short read / unexpected EOF` trên Docker BuildKit), tinh chỉnh truy vấn `SessionsController` và chuyển cổng host Docker sang `8088:8080` (App) và `5439:5432` (PostgreSQL).
- Bổ sung 4 tính năng nâng cao (không thay đổi schema PostgreSQL): Auto-Reply Bot nội bộ (`AutoReplyBotService`, tài khoản seed `system_bot` + nút gợi ý nhanh khi `WAITING`), chỉ báo `TYPING` real-time, trạng thái tin nhắn `SENT`/`DELIVERED`/`READ` (`MSG_READ` & `MSG_STATUS_UPDATE`), và Bảng Giám sát kết nối Server (`GET /api/monitor/connections` + `ServerMonitorModal`).
- Kiểm thử thành công thực tế trên Docker Compose (`http://localhost:8088`) toàn bộ các luồng Auth, Sessions, WebSocket thuần, Reconnect Sync, Auto-Bot, Typing, Read Status và Live Monitor.
- Nâng cấp `README.md` đầy đủ sơ đồ kiến trúc Mermaid, bảng gói tin `ChatPacket`, cấu trúc thư mục, kịch bản test nhanh và hướng dẫn deploy Render.
