# Dự án: App Công thức nấu ăn GreenKitchen

## 1. Tổng quan & Mục tiêu
- **Tên dự án:** GreenKitchen — Ứng dụng di động tra cứu, chia sẻ và quản lý công thức nấu ăn.
- **Kho mã nguồn:** https://github.com/KhoaSuyThan/GreenKitchen
- **Trạng thái:** Đang bảo trì & nâng cấp tính năng (Mobile Flutter).
- **Mục tiêu:** Giúp người dùng tìm kiếm công thức nấu ăn theo danh mục, xem hướng dẫn chi tiết (hỗ trợ dịch tiếng Việt tự động), lưu món yêu thích, theo dõi lịch sử đã xem và đóng góp công thức mới lên cộng đồng có quy trình kiểm duyệt bởi Admin.

## 2. Công nghệ sử dụng
- **Nền tảng Mobile:** Flutter (Dart SDK `^3.8.1`), hỗ trợ Android & iOS.
- **Backend & Cơ sở dữ liệu (BaaS):** Firebase (`firebase_core`, `firebase_auth` cho xác thực, `cloud_firestore` cho dữ liệu công thức/người dùng/duyệt bài, `firebase_storage` cho lưu trữ hình ảnh món ăn).
- **Quản lý trạng thái & Tiện ích:** `provider`, `http` (gọi API công thức bên ngoài), `shared_preferences` (lưu cài đặt cục bộ), `cached_network_image` (cache ảnh mượt mà), `translator` (dịch tự động công thức), `convex_bottom_bar`, `google_fonts`, `url_launcher`.

## 3. Các phân hệ chức năng chính
- **Tài khoản & Bảo mật:** Đăng nhập (`login_screen`), Đăng ký (`register_screen`), Đổi mật khẩu (`change_password_screen`), quản lý Hồ sơ cá nhân (`profile_body`) qua Firebase Authentication.
- **Khám phá & Tra cứu công thức:**
  - Trang chủ (`home_screen`) và danh sách toàn bộ món ăn theo danh mục (`all_meals_screen`, `category_model`, `meal`).
  - Màn hình Chi tiết công thức (`recipe_details_screen`) hiển thị nguyên liệu, cách làm, tích hợp API công thức (`api_congthuc.dart`, `api_service.dart`) và dịch tiếng Việt.
- **Cá nhân hóa người dùng:**
  - Danh sách món ăn Yêu thích (`favorite_screen`, `favorite_service`).
  - Lịch sử món ăn đã xem (`history_screen`, `history_service`).
  - Cài đặt giao diện & tùy chỉnh ứng dụng (`SettingsScreen`, `ThemeApp`).
- **Đóng góp & Kiểm duyệt cộng đồng (Admin):**
  - Người dùng gửi công thức nấu ăn mới (`AddRecipeFormScreen`).
  - Quản trị viên thêm công thức trực tiếp (`AdminAddRecipeScreen`) và phê duyệt/từ chối công thức người dùng đóng góp (`AdminApprovalScreen`).
- **Hỗ trợ & Thông tin:** Trung tâm trợ giúp (`HelpCenterScreen`), Giới thiệu ứng dụng (`AboutAppScreen`) và Điều khoản pháp lý (`legal_screens`).
