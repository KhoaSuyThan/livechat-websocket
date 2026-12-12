using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LiveChat.Api.Models;

/// <summary>
/// Cam xuc (reaction) ma Khach hang hoac Nhan vien tha tren mot tin nhan
/// </summary>
[Table("message_reactions")]
public class MessageReaction
{
    [Key]
    [Column("id")]
    public long Id { get; set; }

    [Column("message_id")]
    public long MessageId { get; set; }

    [Column("user_id")]
    public long UserId { get; set; }

    [Required]
    [MaxLength(16)]
    [Column("emoji")]
    public string Emoji { get; set; } = string.Empty;

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(MessageId))]
    public Message? Message { get; set; }

    [ForeignKey(nameof(UserId))]
    public User? User { get; set; }
}
