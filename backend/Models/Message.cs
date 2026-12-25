using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LiveChat.Api.Models;

/// <summary>
/// Tin nhan trong phien ho tro, luu lich su va ho tro dong bo khi reconnect
/// </summary>
[Table("messages")]
public class Message
{
    [Key]
    [Column("id")]
    public long Id { get; set; }

    [Column("session_id")]
    public long SessionId { get; set; }

    [Column("sender_id")]
    public long SenderId { get; set; }

    [MaxLength(64)]
    [Column("client_msg_id")]
    public string? ClientMsgId { get; set; }

    [Required]
    [Column("content")]
    public string Content { get; set; } = string.Empty;

    [Required]
    [MaxLength(20)]
    [Column("msg_type")]
    public string MsgType { get; set; } = MessageTypes.Text;

    [Required]
    [MaxLength(20)]
    [Column("status")]
    public string Status { get; set; } = MessageStatuses.Sent;

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("reply_to_msg_id")]
    public long? ReplyToMsgId { get; set; }

    [Column("is_recalled")]
    public bool IsRecalled { get; set; }

    [Column("edited_at")]
    public DateTime? EditedAt { get; set; }

    [Column("attachment_id")]
    public long? AttachmentId { get; set; }

    [Column("is_pinned")]
    public bool IsPinned { get; set; }

    [ForeignKey(nameof(SessionId))]
    public ChatSession? Session { get; set; }

    [ForeignKey(nameof(SenderId))]
    public User? Sender { get; set; }

    [ForeignKey(nameof(ReplyToMsgId))]
    public Message? ReplyToMessage { get; set; }

    [ForeignKey(nameof(AttachmentId))]
    public Attachment? Attachment { get; set; }

    public ICollection<MessageReaction> Reactions { get; set; } = new List<MessageReaction>();
}

public static class MessageTypes
{
    public const string Text = "TEXT";
    public const string System = "SYSTEM";
    public const string Image = "IMAGE";
    public const string File = "FILE";
    public const string Voice = "VOICE";
    public const string Video = "VIDEO";
}

public static class MessageStatuses
{
    public const string Sent = "SENT";
    public const string Delivered = "DELIVERED";
    public const string Read = "READ";
}
