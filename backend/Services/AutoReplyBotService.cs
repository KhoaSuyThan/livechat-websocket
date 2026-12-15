using LiveChat.Api.Models;

namespace LiveChat.Api.Services;

/// <summary>
/// Auto-Reply Bot noi bo (Rule-based) chi hoat dong khi phien chat dang o trang thai WAITING.
/// Phan hoi theo dung bo phan khach hang da chon (DEV, BA, PM) va tu dong dung khi Nhan vien tiep nhan.
/// </summary>
public class AutoReplyBotService
{
    public const string BotUsername = "system_bot";
    public const string BotDisplayName = "Trợ lý ảo (Auto-Bot)";

    public string GetWelcomeMessage(string customerName, string? department = SupportDepartments.Dev)
    {
        var dept = SupportDepartments.Normalize(department);
        return dept switch
        {
            SupportDepartments.Ba =>
                $"Xin chào {customerName}! Bạn đã kết nối tới bộ phận **BA (Yêu cầu tính năng)**.\n" +
                "Trong lúc chờ BA tiếp nhận, bạn có thể nhắn số hoặc bấm gợi ý:\n" +
                "• 1 - Hướng dẫn mô tả tính năng mới\n" +
                "• 2 - Quy trình tiếp nhận & nâng cấp App\n" +
                "• 3 - Gặp trực tiếp BA phụ trách",

            SupportDepartments.Pm =>
                $"Xin chào {customerName}! Bạn đã kết nối tới bộ phận **PM (Báo giá & Tiến độ)**.\n" +
                "Trong lúc chờ PM tiếp nhận, bạn có thể nhắn số hoặc bấm gợi ý:\n" +
                "• 1 - Hỏi báo giá & gói bảo trì App\n" +
                "• 2 - Kiểm tra tiến độ / deadline dự án\n" +
                "• 3 - Gặp trực tiếp Quản lý dự án (PM)",

            _ =>
                $"Xin chào {customerName}! Bạn đã kết nối tới bộ phận **Kỹ thuật (Dev - Sửa lỗi App)**.\n" +
                "Trong lúc chờ Dev tiếp nhận, bạn có thể nhắn số hoặc bấm gợi ý:\n" +
                "• 1 - Hướng dẫn báo lỗi / Bug nhanh\n" +
                "• 2 - Gửi ảnh chụp màn hình & phiên bản App\n" +
                "• 3 - Gặp trực tiếp lập trình viên (Dev)"
        };
    }

    public string GenerateReply(string userInput, string? department = SupportDepartments.Dev)
    {
        var text = (userInput ?? string.Empty).Trim().ToLowerInvariant();
        var dept = SupportDepartments.Normalize(department);

        if (text.Contains("cảm ơn") || text.Contains("cam on") || text.Contains("thank"))
        {
            return "Rất vui được hỗ trợ bạn! Yêu cầu của bạn vẫn đang được giữ ưu tiên trong hàng đợi bộ phận.";
        }

        if (dept == SupportDepartments.Ba)
        {
            if (text == "1" || text.Contains("tính năng") || text.Contains("tinh nang") || text.Contains("mô tả"))
            {
                return "Để BA phân tích nhanh yêu cầu tính năng mới, bạn vui lòng cung cấp:\n" +
                       "1) Tên màn hình / chức năng muốn thêm hoặc sửa\n" +
                       "2) Mục tiêu sử dụng thực tế của người dùng\n" +
                       "3) Ảnh mẫu / phác thảo (nếu có — bạn có thể dán trực tiếp Ctrl+V).";
            }

            if (text == "2" || text.Contains("quy trình") || text.Contains("nâng cấp") || text.Contains("duyệt"))
            {
                return "Quy trình nâng cấp tính năng App gồm 3 bước: BA chốt yêu cầu & thiết kế luồng → PM báo chi phí/tiến độ → Dev triển khai và bàn giao bản test cho bạn nghiệm thu.";
            }

            if (text == "3" || text.Contains("nhân viên") || text.Contains("gặp") || text.Contains("trực tiếp"))
            {
                return "Yêu cầu gặp trực tiếp BA đã được đánh dấu ưu tiên. Bạn cứ giữ cửa sổ này — hệ thống sẽ tự đồng bộ tin nhắn kể cả khi mạng chập chờn.";
            }

            return "Tôi đã ghi nhận ý tưởng/yêu cầu tính năng của bạn cho bộ phận BA. Trong lúc chờ BA tiếp nhận, bạn có thể bấm gợi ý 1, 2 hoặc 3 bên dưới nhé.";
        }

        if (dept == SupportDepartments.Pm)
        {
            if (text == "1" || text.Contains("giá") || text.Contains("gia") || text.Contains("phí") || text.Contains("deal") || text.Contains("hợp đồng"))
            {
                return "Để PM báo giá & đề xuất gói triển khai chính xác, bạn vui lòng nhắn thêm:\n" +
                       "1) Nền tảng App (iOS / Android / Web)\n" +
                       "2) Phạm vi cần báo giá (làm mới, thêm tính năng hay bảo trì)\n" +
                       "3) Ngân sách hoặc mốc thời gian mong muốn.";
            }

            if (text == "2" || text.Contains("tiến độ") || text.Contains("tien do") || text.Contains("deadline") || text.Contains("bàn giao"))
            {
                return "Bạn vui lòng cung cấp **Tên dự án / Mã hợp đồng** để PM kiểm tra tiến độ Sprint hiện tại và lịch bàn giao mới nhất ngay khi tiếp nhận phiên!";
            }

            if (text == "3" || text.Contains("nhân viên") || text.Contains("gặp") || text.Contains("trực tiếp"))
            {
                return "Yêu cầu trao đổi trực tiếp với PM đã được chuyển ưu tiên. PM sẽ phản hồi ngay khi tiếp nhận phiên hỗ trợ này.";
            }

            return "Tôi đã ghi nhận thông tin trao đổi của bạn cho bộ phận PM (Báo giá & Tiến độ). Trong lúc chờ, bạn có thể chọn gợi ý 1, 2 hoặc 3 nhé.";
        }

        // Mac dinh: bo phan DEV (Ky thuat / Fix Bug)
        if (text == "1" || text.Contains("lỗi") || text.Contains("loi") || text.Contains("bug") || text.Contains("crash") || text.Contains("hỏng"))
        {
            return "Để đội ngũ Dev tái hiện và sửa lỗi nhanh nhất, bạn vui lòng mô tả:\n" +
                   "1) Các bước thao tác dẫn tới lỗi\n" +
                   "2) Thiết bị & phiên bản App đang dùng (iOS/Android/Web)\n" +
                   "3) Thời điểm xảy ra lỗi hoặc mã lỗi hiển thị.";
        }

        if (text == "2" || text.Contains("ảnh") || text.Contains("anh") || text.Contains("màn hình") || text.Contains("log"))
        {
            return "Bạn có thể chụp ảnh màn hình lỗi rồi dán trực tiếp (**Ctrl+V**) hoặc kéo thả ảnh/file log vào ngay khung chat này. Đội Dev sẽ xem ngay khi tiếp nhận!";
        }

        if (text == "3" || text.Contains("nhân viên") || text.Contains("dev") || text.Contains("gặp") || text.Contains("trực tiếp"))
        {
            return "Yêu cầu gặp trực tiếp lập trình viên (Dev) đã được đưa lên đầu hàng đợi kỹ thuật. Hệ thống sẽ tự kết nối lại và đồng bộ tin nhắn nếu mạng tạm gián đoạn.";
        }

        return "Tôi đã ghi nhận báo lỗi của bạn và chuyển vào hàng đợi bộ phận Kỹ thuật (Dev). Trong lúc chờ, bạn có thể bấm gợi ý 1, 2 hoặc 3 bên dưới nhé.";
    }
}
