using System.ComponentModel.DataAnnotations;

namespace LiveChat.Api.Models;

public record RegisterRequest(
    [Required, MinLength(3), MaxLength(50)] string Username,
    [Required, MinLength(4), MaxLength(100)] string Password,
    [Required, MinLength(2), MaxLength(100)] string FullName,
    string? Role
);

public record LoginRequest(
    [Required] string Username,
    [Required] string Password
);

public record UserDto(
    long Id,
    string Username,
    string FullName,
    string Role,
    bool IsOnline
);

public record AuthResponse(
    string Token,
    UserDto User
);

public record CreateSessionRequest(
    string? InitialMessage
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
    DateTime? LastMessageAt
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
    DateTime CreatedAt
);
