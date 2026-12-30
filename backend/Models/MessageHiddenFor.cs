using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LiveChat.Api.Models;

/// <summary>
/// Luu cac tin nhan da bi go/thu hoi rieng o phia tung nguoi dung (kieu Messenger "Remove for you").
/// Ben kia van thay tin nhan binh thuong.
/// </summary>
[Table("message_hidden_for")]
public class MessageHiddenFor
{
    [Key]
    [Column("id")]
    public long Id { get; set; }

    [Column("message_id")]
    public long MessageId { get; set; }

    [Column("user_id")]
    public long UserId { get; set; }

    [Column("hidden_at")]
    public DateTime HiddenAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(MessageId))]
    public Message? Message { get; set; }

    [ForeignKey(nameof(UserId))]
    public User? User { get; set; }
}
