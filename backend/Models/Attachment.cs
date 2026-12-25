using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LiveChat.Api.Models;

/// <summary>
/// Tep dinh kem hoac hinh anh duoc upload trong phien chat (luu BYTEA trong PostgreSQL)
/// </summary>
[Table("attachments")]
public class Attachment
{
    [Key]
    [Column("id")]
    public long Id { get; set; }

    [Column("session_id")]
    public long SessionId { get; set; }

    [Column("uploader_id")]
    public long UploaderId { get; set; }

    [Required]
    [MaxLength(255)]
    [Column("file_name")]
    public string FileName { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    [Column("content_type")]
    public string ContentType { get; set; } = string.Empty;

    [Column("file_size")]
    public long FileSize { get; set; }

    [Column("is_image")]
    public bool IsImage { get; set; }

    [Column("is_audio")]
    public bool IsAudio { get; set; }

    [Column("is_video")]
    public bool IsVideo { get; set; }

    [Column("duration_seconds")]
    public int? DurationSeconds { get; set; }

    [Required]
    [Column("data")]
    public byte[] Data { get; set; } = Array.Empty<byte>();

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(SessionId))]
    public ChatSession? Session { get; set; }

    [ForeignKey(nameof(UploaderId))]
    public User? Uploader { get; set; }
}
