---
name: db-sync
description: Hướng dẫn quản trị schema PostgreSQL, đồng bộ script SQL tại database/init.sql và seeding tự động trong Program.cs cho dự án Live Chat Support.
---

# Kỹ năng Quản trị & Đồng bộ CSDL PostgreSQL (`db-sync`)

Áp dụng khi cần thiết kế schema mới, bổ sung bảng/cột hoặc đồng bộ dữ liệu cho hệ thống **Live Chat Support**.

## 1. Nguyên tắc An toàn CSDL Bắt buộc
* **Xin phép người dùng trước khi sửa:** Bất kỳ thay đổi cấu trúc bảng, cột, khóa ngoại hoặc index nào **BẮT BUỘC** phải có kế hoạch (Plan) và được người dùng xác nhận trước khi thực thi.
* **Không làm mất dữ liệu hiện có:** Luôn dùng cú pháp an toàn của PostgreSQL (`IF NOT EXISTS`):
  ```sql
  CREATE TABLE IF NOT EXISTS chat_sessions (
      ...
  );

  ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS client_msg_id VARCHAR(64);
  ```

## 2. Quy trình Đồng bộ 4 Bước
Mỗi khi thêm thực thể mới hoặc sửa đổi cấu trúc CSDL:
1. **Bước 1 - Tạo/Sửa Model C# (`backend/Models/`):**
   * Định nghĩa thuộc tính, kiểu dữ liệu, ràng buộc DataAnnotations (`[Key]`, `[Required]`, `[MaxLength]`).
2. **Bước 2 - Đăng ký vào DbContext (`backend/Data/AppDbContext.cs`):**
   * Thêm `DbSet<TEntity>` vào `AppDbContext`.
   * Cấu hình quan hệ, `CHECK` constraint và index (ví dụ `idx_messages_client_dedup`) trong `OnModelCreating`.
3. **Bước 3 - Cập nhật Script SQL trong `database/init.sql`:**
   * Viết script PostgreSQL tương ứng, đảm bảo chạy lại nhiều lần không lỗi (`IF NOT EXISTS`).
4. **Bước 4 - Cập nhật Logic Seeding Tự động (`backend/Program.cs`):**
   * Bổ sung logic kiểm tra/tạo bảng và khởi tạo tài khoản mẫu (`agent1`, `agent2`, `customer1`) trong `Program.cs` để ứng dụng tự chạy được trên cả Docker local lẫn Render PostgreSQL mới tạo.

## 3. Thứ tự Phụ thuộc Khóa ngoại (FK Hierarchy)
Luôn tuân theo thứ tự phân cấp bảng khi tạo hoặc seed dữ liệu:
1. `users` (Khách hàng và Nhân viên hỗ trợ).
2. `chat_sessions` (Phiên hỗ trợ liên kết `customer_id` và `agent_id` tới `users`).
3. `messages` (Tin nhắn liên kết `session_id` tới `chat_sessions` và `sender_id` tới `users`).
