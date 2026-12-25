using System.ComponentModel.DataAnnotations;

namespace LiveChat.Api.Models;

public record RegisterRequest(
    [Required, RegularExpression(@"^[a-zA-Z0-9_.-]{3,30}$", ErrorMessage = "Tên đăng nhập gồm 3-30 ký tự không dấu (chữ, số, '.', '_', '-').")] string Username,
    [Required, RegularExpression(@"^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z\d\s]).{8,100}$", ErrorMessage = "Mật khẩu tối thiểu 8 ký tự, gồm ít nhất 1 chữ cái, 1 chữ số và 1 ký tự đặc biệt.")] string Password,
    [Required, MinLength(2, ErrorMessage = "Họ và tên tối thiểu 2 ký tự."), MaxLength(100, ErrorMessage = "Họ và tên tối đa 100 ký tự.")] string FullName,
    string? Role,
    string? Department = null
);

public record LoginRequest(
    [Required] string Username,
    [Required] string Password
);

public record CustomerEnterRequest(
    [Required, MaxLength(120)] string Contact,
    [MaxLength(100)] string? DisplayName = null
);

public record UserDto(
    long Id,
    string Username,
    string FullName,
    string Role,
    bool IsOnline,
    string? AvatarUrl = null,
    DateTime? CreatedAt = null,
    string? Department = null,
    string? Phone = null,
    string? Email = null
);

public record UpdateProfileRequest(
    [Required, MinLength(2), MaxLength(100)] string FullName
);

public record ChangePasswordRequest(
    [Required] string CurrentPassword,
    [Required, RegularExpression(@"^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z\d\s]).{8,100}$", ErrorMessage = "Mật khẩu mới tối thiểu 8 ký tự, gồm ít nhất 1 chữ cái, 1 chữ số và 1 ký tự đặc biệt.")] string NewPassword
);

public record AuthResponse(
    string Token,
    UserDto User
);

public record CreateSessionRequest(
    [MaxLength(2000)] string? InitialMessage,
    string? Department = null,
    [MaxLength(120)] string? ProjectName = null
);

public record AssignSessionRequest(
    [Required] string Department,
    string? ProjectName = null
);

public record UpdateSessionProjectRequest(
    [Required, MaxLength(120)] string ProjectName
);

public record TransferSessionRequest(
    [Required] string Department
);

public record NotificationDto(
    long Id,
    long? SessionId,
    string Type,
    string Title,
    string Body,
    bool IsRead,
    DateTime CreatedAt
);

public record NotificationListResponse(
    int UnreadCount,
    List<NotificationDto> Items
);

public record CustomerProjectDto(
    long Id,
    string Name,
    string StatusLabel,
    string? Summary
);

public record RateSessionRequest(
    [Range(1, 5)] short Rating,
    [MaxLength(500)] string? Comment
);

public record CreateQuickReplyRequest(
    [Required, MaxLength(30)] string Shortcut,
    [Required, MaxLength(100)] string Title,
    [Required, MaxLength(1000)] string Content
);

public record AttachmentDto(
    long Id,
    string FileName,
    string ContentType,
    long FileSize,
    bool IsImage,
    string Url,
    bool IsAudio = false,
    int? DurationSeconds = null,
    bool IsVideo = false
);

public record ReactionDto(
    string Emoji,
    long UserId,
    string UserName
);

public record ReplyPreviewDto(
    long Id,
    string SenderName,
    string Content,
    string MsgType,
    bool IsRecalled
);

public record QuickReplyDto(
    long Id,
    string Shortcut,
    string Title,
    string Content,
    long? CreatedBy
);

public record SessionDto(
    long Id,
    long CustomerId,
    string CustomerName,
    bool CustomerOnline,
    long? AgentId,
    string? AgentName,
    bool AgentOnline,
    string Status,
    DateTime CreatedAt,
    DateTime? ClosedAt,
    string? LastMessage,
    DateTime? LastMessageAt,
    short? Rating = null,
    string? RatingComment = null,
    string? CustomerAvatarUrl = null,
    string? AgentAvatarUrl = null,
    string? Department = null,
    string? ProjectName = null,
    bool BotActive = true,
    int? QueuePosition = null,
    DateTime? QueuedAt = null
);

public record MessageDto(
    long Id,
    long SessionId,
    long SenderId,
    string SenderName,
    string SenderRole,
    string? ClientMsgId,
    string Content,
    string MsgType,
    string Status,
    DateTime CreatedAt,
    ReplyPreviewDto? ReplyTo = null,
    bool IsRecalled = false,
    DateTime? EditedAt = null,
    AttachmentDto? Attachment = null,
    List<ReactionDto>? Reactions = null,
    bool IsPinned = false,
    string? SenderAvatarUrl = null
);
