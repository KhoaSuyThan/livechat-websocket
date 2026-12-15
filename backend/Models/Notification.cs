using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LiveChat.Api.Models;

/// <summary>
/// Thong bao luu tru trong PostgreSQL cho Nhan vien (phan cong phien moi, chuyen bo phan)
/// </summary>
[Table("notifications")]
public class Notification
{
    [Key]
    [Column("id")]
    public long Id { get; set; }

    [Column("user_id")]
    public long UserId { get; set; }

    [Column("session_id")]
    public long? SessionId { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("type")]
    public string Type { get; set; } = NotificationTypes.SessionAssigned;

    [Required]
    [MaxLength(150)]
    [Column("title")]
    public string Title { get; set; } = string.Empty;

    [Required]
    [Column("body")]
    public string Body { get; set; } = string.Empty;

    [Column("is_read")]
    public bool IsRead { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(UserId))]
    public User? User { get; set; }

    [ForeignKey(nameof(SessionId))]
    public ChatSession? Session { get; set; }
}

public static class NotificationTypes
{
    public const string SessionAssigned = "SESSION_ASSIGNED";
    public const string SessionTransferred = "SESSION_TRANSFERRED";
}
