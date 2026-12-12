using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LiveChat.Api.Models;

/// <summary>
/// Phien ho tro khach hang (WAITING -> ACTIVE -> CLOSED)
/// </summary>
[Table("chat_sessions")]
public class ChatSession
{
    [Key]
    [Column("id")]
    public long Id { get; set; }

    [Column("customer_id")]
    public long CustomerId { get; set; }

    [Column("agent_id")]
    public long? AgentId { get; set; }

    [Required]
    [MaxLength(20)]
    [Column("status")]
    public string Status { get; set; } = SessionStatuses.Waiting;

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("closed_at")]
    public DateTime? ClosedAt { get; set; }

    [Column("rating")]
    public short? Rating { get; set; }

    [Column("rating_comment")]
    public string? RatingComment { get; set; }

    [ForeignKey(nameof(CustomerId))]
    public User? Customer { get; set; }

    [ForeignKey(nameof(AgentId))]
    public User? Agent { get; set; }
}

public static class SessionStatuses
{
    public const string Waiting = "WAITING";
    public const string Active = "ACTIVE";
    public const string Closed = "CLOSED";
}
