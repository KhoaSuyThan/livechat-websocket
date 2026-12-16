# KỊCH BẢN THUYẾT TRÌNH & DEMO TRỰC TIẾP (NHÓM 3 THÀNH VIÊN)

- **Đề tài:** Hệ thống Chat hỗ trợ khách hàng trực tuyến (Live Chat Support — WebSocket)
- **Link Web Live:** `https://livechat-support-ltmmt.onrender.com`
- **Mật khẩu chung các tài khoản demo:** `12345678@Khoa`
- **Tổng thời lượng dự kiến:** ~18 phút trình bày & demo + ~10 phút vấn đáp = **28–30 phút**

---

## 1. PHÂN CÔNG THIẾT BỊ & TÀI KHOẢN (ĐẠT CHUẨN ≥ 2 MÁY VẬT LÝ)

> **Nguyên tắc vàng:** **Khoa** trình bày chính và cắm máy chiếu nên đóng vai **Khách hàng (`customer1`)** để thầy quan sát trực tiếp toàn bộ luồng AI, gửi ảnh, Packet Log, mất mạng & Outbox ngay trên màn hình lớn. **Nam** và **Huy** dùng máy riêng (bật **4G** để có địa chỉ IP vật lý khác máy chiếu) đóng vai **Nhân viên hỗ trợ**.

| Thành viên | Thiết bị & Mạng | Vai trò & Tài khoản đăng nhập | Nhiệm vụ chính lúc Demo |
| :--- | :--- | :--- | :--- |
| **Khoa** *(Trình bày chính)* | **Laptop 1** (cắm máy chiếu, WiFi A) | • Tab chính: **Khách hàng `customer1`**<br>• Tab ẩn danh phụ: **`dev1`** *(chỉ để mở Live Monitor lên màn hình chiếu)* | Trình bày & thao tác chính trên máy chiếu: mở Live Monitor, test Chatbot AI + Guardrail, chọn PM, gửi ảnh, mở Packet Log, **test rớt mạng + Outbox + Sync**, test Rate Limit, đánh giá 5 sao. |
| **Nam** | **Laptop 2 / Điện thoại** (dùng **4G riêng**) | **Nhân viên `pm1`** (PM Hoàng Nam) | Nhận chuông thông báo khi Khoa chọn PM, nhắn trả lời (tắt Chatbot), xem ảnh Khoa gửi, bấm **Chuyển bộ phận sang BA**. |
| **Huy** | **Laptop 3 / Điện thoại** (WiFi/4G) | **Nhân viên `ba1`** (BA Thu Trang) | Nhận chuông khi Nam chuyển phiên sang BA, nhắn tin vào đúng lúc Khoa đang mất mạng (Cảnh 5), bấm **Đóng phiên hỗ trợ** (Cảnh 6). |

*(Nếu lúc lên bảng chỉ dùng 2 máy: Khoa cầm Laptop 1 chiếu `customer1` + tab ẩn danh `dev1`; Nam hoặc Huy cầm Máy 2 chạy `pm1` trên 4G.)*

---

## 2. CHECKLIST 5 PHÚT TRƯỚC KHI LÊN BẢNG (BẮT BUỘC LÀM)

1. **Đánh thức Render Server:** Mở sẵn `https://livechat-support-ltmmt.onrender.com` trước 5 phút (tránh gói Free ngủ sau 15 phút rảnh gây chờ 30–50 giây).
2. **Tắt thông báo riêng tư** trên Laptop 1 (Zalo, Messenger, Facebook) để không nhảy pop-up lên máy chiếu.
3. **Mở sẵn trên Laptop 1 (Khoa):**
   - Cửa sổ thường: Tab 1 = Slide PDF (Fullscreen), Tab 2 = Web đăng nhập sẵn **`customer1`** / `12345678@Khoa`.
   - Cửa sổ Ẩn danh (để sẵn dưới thanh Taskbar): Đăng nhập sẵn **`dev1`** / `12345678@Khoa` và mở sẵn cửa sổ **Live Monitor**.
   - Lưu sẵn **1 tấm ảnh nhẹ (< 1 MB)** ngoài Desktop để kéo thả / gửi nhanh ở Cảnh 3.
4. **Chuẩn bị sẵn trên Máy 2 (Nam):** Đang bật **4G** (tắt WiFi), đăng nhập sẵn **`pm1`** / `12345678@Khoa`.
5. **Chuẩn bị sẵn trên Máy 3 (Huy):** Đăng nhập sẵn **`ba1`** / `12345678@Khoa`.

---

## 3. PHÂN CHIA THUYẾT TRÌNH SLIDE (8–9 PHÚT)

| Người trình bày | Slide phụ trách | Thời lượng | Trọng tâm cần nói (KHÔNG đọc nguyên văn slide) |
| :--- | :--- | :---: | :--- |
| **Huy** | Slide **01 → 04** | ~2.5 phút | Giới thiệu nhóm, bài toán IT Outsource, tại sao dùng WebSocket thay HTTP Polling, điểm qua công nghệ (.NET 8, React, PostgreSQL, Groq AI, Render). |
| **Khoa** | Slide **05 → 08** | ~3.5 phút | **Trọng tâm LTMMT:** Kiến trúc 3 tầng tách kênh WS/REST; gói tin `ChatPacket`, `ConcurrentDictionary + SemaphoreSlim`, Round-Robin; quy trình 5 bước phục hồi mất mạng (Outbox + Sync + Idempotency); ERD 7 bảng & bảo mật JWT/Rate Limit. |
| **Nam** | Slide **09 → 12** | ~2.5 phút | Chức năng 2 phía Customer & Support Agent; chỉ vào bảng Load Test (30 clients, 25.2 ms RTT, 100% ACK, 0 trùng); Ưu–Nhược điểm & Hướng phát triển → chốt chuyển sang **Khoa Demo trực tiếp**. |

---

## 4. KỊCH BẢN DEMO TRỰC TIẾP (6 CẢNH — ~9 PHÚT)

### CẢNH 1: Chứng minh kết nối ≥ 2 máy vật lý & Live Monitor (1.5 phút)
- **Khoa (Laptop 1 — Máy chiếu):** Mở cửa sổ Ẩn danh (`dev1`) đang bật **Live Monitor** lên màn hình chiếu.
  - *Lời dẫn:* *"Thưa thầy, hiện tại cả 3 máy vật lý của nhóm em đều đang kết nối trực tiếp vào Server triển khai trên Render. Trên bảng Giám sát Server (Live Monitor), thầy có thể thấy rõ các kết nối WebSocket đang hoạt động kèm **địa chỉ IP vật lý khác nhau** (do máy bạn Nam đang dùng 4G), độ trễ **Ping RTT (ms)** và **lưu lượng Bytes nhận/gửi** cập nhật real-time."*
- Khoa thu nhỏ cửa sổ Ẩn danh, chuyển sang cửa sổ chính **`customer1`** để bắt đầu demo từ góc nhìn Khách hàng.

---

### CẢNH 2: Mở chat ngay, Tách biệt dự án (JWT) & Chatbot Groq AI (2 phút)
- **Khoa (Laptop 1 — `customer1`):**
  1. Bấm **Cuộc trò chuyện mới** (hoặc dùng khung chat vừa mở sẵn). Chỉ cho thầy thấy danh sách **2 dự án riêng** của `customer1`: `Live Chat Support` và `GreenKitchen`.
     - *Lời dẫn:* *"Mỗi khách hàng chỉ thấy đúng dự án của mình nhờ tách biệt bằng JWT Token — nếu đăng nhập bằng `customer2` sẽ không thấy 2 dự án này để chống lộ dữ liệu."*
  2. Click chọn dự án **`GreenKitchen`**, hỏi Chatbot AI:
     > `"Dự án GreenKitchen của tôi đang làm về gì và dùng công nghệ nào?"`
  3. Chờ 1–2 giây → AI trả lời đúng theo tài liệu `greenkitchen.md`.
  4. Test **Guardrail chặn hỏi ngoài lề**, nhắn tiếp:
     > `"Giải giúp tôi bài toán phương trình bậc 2"`
  5. AI từ chối lịch sự, chỉ hỗ trợ đúng nghiệp vụ dự án.
     - *Lời dẫn:* *"Chatbot có lớp Guardrail chặn câu hỏi ngoài lề và giới hạn 10 lượt/phiên để chống lạm dụng API."*

---

### CẢNH 3: Phân công Round-Robin, Nhân viên tiếp quản & Gửi ảnh đa phương tiện (1.5 phút)
- **Khoa (Laptop 1 — `customer1`):** Click chọn liên hệ phòng ban **PM (Quản lý dự án)**.
  - *Lời dẫn:* *"Em vừa yêu cầu gặp phòng ban PM, Server tự động chạy Round-Robin phân công cho nhân viên `pm1` (bạn Nam) và bắn thông báo real-time tới máy bạn Nam."*
- **Nam (Máy 2 — `pm1`):**
  1. Nghe âm báo, bấm vào **Chuông thông báo** → mở thẳng phiên chat của Khoa.
  2. Gõ dấu **`/`** chọn 1 mẫu câu nhanh (hoặc nhắn `"Chào anh, em là PM Hoàng Nam hỗ trợ dự án GreenKitchen ạ"`) rồi bấm Gửi.
- **Khoa (Laptop 1 — `customer1`):**
  1. Tin nhắn từ máy Nam hiện lên màn hình chiếu ngay lập tức, đồng thời thanh trạng thái **Chatbot tự động tắt**.
     - *Lời dẫn:* *"Ngay khi nhân viên nhắn câu đầu tiên, Chatbot tự động dừng để nhân viên tiếp quản hoàn toàn."*
  2. Khoa **gửi 1 tấm ảnh** (kéo thả hoặc dán Ctrl+V) + bấm **thả tim / Reply** 1 tin nhắn của Nam.
     - *Lời dẫn:* *"Ảnh và tệp dưới 5MB được upload qua kênh REST API riêng rồi mới gửi đường dẫn qua WebSocket, tránh làm nghẽn nhịp Heartbeat PING/PONG."*

---

### CẢNH 4: Chuyển bộ phận real-time (PM → BA) (1 phút)
- **Khoa (ra hiệu cho Nam):** *"Giả sử vấn đề này cần bộ phận phân tích nghiệp vụ BA xử lý, bạn Nam sẽ chuyển phiên sang phòng ban BA."*
- **Nam (Máy 2 — `pm1`):** Bấm **Chuyển bộ phận** → chọn **BA (Phân tích nghiệp vụ)**.
- **Huy (Máy 3 — `ba1`):**
  1. Chuông thông báo bên máy Huy nổ real-time → Huy click vào phiên chat (thấy nguyên lịch sử + ảnh cũ).
  2. Huy nhắn sang: `"Chào anh, em là BA Thu Trang đã tiếp nhận yêu cầu từ PM ạ!"`
- **Khoa (Laptop 1 — `customer1`):** Trên màn hình chiếu hiện ngay dòng thông báo hệ thống đã chuyển sang **BA Thu Trang** kèm tin nhắn mới của Huy.

---

### CẢNH 5 (QUAN TRỌNG NHẤT): Xử lý mất kết nối, Outbox & Đồng bộ 0 mất/trùng tin (2 phút)
- **Khoa (Laptop 1 — `customer1`):**
  1. Bấm nút **Log gói tin (Network Packet Log)** trên thanh màu đen để mở cột log bên phải cho thầy quan sát trực tiếp các gói `PING/PONG`, `CHAT_MSG`, `MSG_ACK`.
  2. Bấm nút **Giả lập rớt mạng** trên thanh đen *(hoặc tắt hẳn WiFi laptop 10 giây nếu muốn demo rớt mạng vật lý 100%)*.
     - Thanh trạng thái chuyển đỏ: **Mất kết nối**.
  3. Trong lúc đang mất mạng, Khoa gõ và gửi **2 tin nhắn**:
     - Tin 1: `"Tin nhắn 1 gửi lúc mất mạng"`
     - Tin 2: `"Tin nhắn 2 gửi lúc mất mạng"`
     - *Lời dẫn:* *"Hai tin này không bị mất mà được đưa vào hàng đợi **Outbox** kèm mã định danh duy nhất `clientMsgId` và lưu bền vững trong `localStorage`."*
- **Huy (Máy 3 — `ba1`):** Ngay lúc Khoa đang mất mạng, Huy nhắn sang 1 tin:
  > `"Tin BA gửi trong lúc khách đang mất mạng"`
- **Khoa (Laptop 1 — `customer1`):** Tắt chế độ **Giả lập rớt mạng** (hoặc bật lại WiFi).
  - Chỉ vào cột **Network Packet Log** bên phải:
    - *Lời dẫn:* *"Thầy quan sát log gói tin ạ: Client tự động nối lại, bắn **`SYNC_REQUEST`** kéo tin bạn Huy gửi lúc nãy về trước, sau đó tự xả 2 tin trong **Outbox** lên Server và nhận **`MSG_ACK`**. Cả 2 máy đều có đủ 3 tin, đúng thứ tự thời gian, **0 tin mất và 0 tin trùng**."*

---

### CẢNH 6: Chống Spam (Rate Limit) & Đóng phiên đánh giá sao (1 phút)
- **Khoa (Laptop 1 — `customer1`):** *(Nhanh trong 10 giây)* Gửi liên tục 11–12 tin ngắn (`"1"`, `"2"`, `"3"`...) trong 5 giây → hệ thống hiện cảnh báo vượt ngưỡng **Rate Limit (10 tin / 5 giây)** và chặn gói thừa.
  - Bật nhanh cửa sổ Ẩn danh **Live Monitor** chỉ ô **Chặn Rate Limit** đã nhảy số > 0, rồi quay lại cửa sổ `customer1`.
- **Huy (Máy 3 — `ba1`):** Bấm **Đóng phiên hỗ trợ**.
- **Khoa (Laptop 1 — `customer1`):**
  1. Khung đánh giá hiện lên → chọn **5 sao** + nhập nhận xét ngắn → bấm Gửi.
  2. Bấm **F5 tải lại trang** → toàn bộ lịch sử tin nhắn, ảnh và đánh giá 5 sao vẫn còn nguyên từ PostgreSQL.
  - *Chốt Demo:* *"Phần Demo trực tiếp của nhóm em xin kết thúc tại đây. Mời thầy và các bạn đặt câu hỏi ạ!"*

---

## 5. PHƯƠNG ÁN DỰ PHÒNG (PLAN B) KHI GẶP SỰ CỐ

| Tình huống rủi ro | Cách xử lý bình tĩnh trong 5 giây |
| :--- | :--- |
| **Render đang ngủ / load chậm lần đầu** | Nói luôn: *"Gói Free của Render vừa tự đánh thức sau thời gian rảnh (như nhược điểm ở Slide 11), chờ khoảng 20–30 giây là vào ạ."* (Đã phòng tránh ở Checklist bước 1). |
| **Groq AI bị chậm hoặc hết hạn mức** | Hệ thống đã có sẵn **Fallback Rule-based**, vẫn tự trả lời bình thường theo từ khóa, không bị treo hay văng lỗi. |
| **WiFi trường chặn WebSocket / quá lag** | Chuyển sang dùng **4G/Hotspot điện thoại** — vì chạy trên Render HTTPS/WSS nên đổi mạng là chạy mượt ngay. |
| **Quên mất 1 tài khoản lúc đang demo** | Nhớ công thức cố định: Nhân viên: `pm1`, `ba1`, `dev1`..`dev3`, `qa1`..`qa2` · Khách: `customer1`, `customer2` · Mật khẩu chung tất cả: **`12345678@Khoa`**. |
