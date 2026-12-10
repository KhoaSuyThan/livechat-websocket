namespace LiveChat.Api.Services;

/// <summary>
/// Auto-Reply Bot noi bo (Rule-based) chi hoat dong khi phien chat dang o trang thai WAITING.
/// Khong phu thuoc API ben ngoai, tu dong dung khi Nhan vien tiep nhan phien.
/// </summary>
public class AutoReplyBotService
{
    public const string BotUsername = "system_bot";
    public const string BotDisplayName = "Trợ lý ảo (Auto-Bot)";

    public string GetWelcomeMessage(string customerName)
    {
        return $"Xin chào {customerName}! Trong lúc chờ nhân viên tiếp nhận, tôi có thể hỗ trợ nhanh cho bạn.\n" +
               "Bạn có thể nhắn số hoặc bấm gợi ý:\n" +
               "• 1 - Giờ làm việc & kênh liên hệ\n" +
               "• 2 - Hướng dẫn báo lỗi kỹ thuật\n" +
               "• 3 - Yêu cầu gặp nhân viên trực tiếp";
    }

    public string GenerateReply(string userInput)
    {
        var text = (userInput ?? string.Empty).Trim().ToLowerInvariant();

        if (text == "1" || text.Contains("giờ") || text.Contains("gio") || text.Contains("làm việc") || text.Contains("mở cửa"))
        {
            return "Giờ làm việc của bộ phận CSKH: 08:00 – 21:00 tất cả các ngày trong tuần (kể cả Thứ 7, Chủ Nhật). Nhân viên sẽ tiếp nhận phiên của bạn ngay khi có mặt.";
        }

        if (text == "2" || text.Contains("lỗi") || text.Contains("loi") || text.Contains("kỹ thuật") || text.Contains("hỏng") || text.Contains("không vào được"))
        {
            return "Để nhân viên kỹ thuật xử lý nhanh nhất, bạn vui lòng mô tả thêm:\n" +
                   "1) Chức năng bạn đang thao tác\n" +
                   "2) Thông báo lỗi hiển thị trên màn hình\n" +
                   "3) Thời điểm xảy ra lỗi. Nhân viên sẽ xem ngay khi tiếp nhận phiên!";
        }

        if (text == "3" || text.Contains("nhân viên") || text.Contains("nhan vien") || text.Contains("tư vấn") || text.Contains("gặp người"))
        {
            return "Yêu cầu gặp nhân viên trực tiếp của bạn đã được ưu tiên trong hàng đợi. Vui lòng giữ cửa sổ này — ngay cả khi mạng chập chờn, hệ thống sẽ tự kết nối lại và đồng bộ tin nhắn cho bạn.";
        }

        if (text.Contains("giá") || text.Contains("gia") || text.Contains("phí") || text.Contains("thanh toán"))
        {
            return "Thông tin chi tiết về bảng giá và phương thức thanh toán sẽ được nhân viên tư vấn báo chính xác theo nhu cầu của bạn ngay khi tiếp nhận phiên này.";
        }

        if (text.Contains("cảm ơn") || text.Contains("cam on") || text.Contains("thank"))
        {
            return "Rất vui được hỗ trợ bạn! Nếu cần thêm thông tin trong lúc chờ nhân viên, bạn cứ nhắn 1, 2 hoặc 3 nhé.";
        }

        return "Tôi đã ghi nhận tin nhắn của bạn và chuyển vào hàng đợi cho nhân viên hỗ trợ. Trong lúc chờ, bạn có thể nhập 1 (Giờ làm việc), 2 (Báo lỗi kỹ thuật) hoặc 3 (Gặp nhân viên trực tiếp).";
    }
}
