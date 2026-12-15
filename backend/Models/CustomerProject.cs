using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LiveChat.Api.Models;

/// <summary>
/// Du an cua tung khach hang (gan cung theo customer_id de tach biet bao mat, khong lo thong tin giua cac khach)
/// </summary>
[Table("customer_projects")]
public class CustomerProject
{
    [Key]
    [Column("id")]
    public long Id { get; set; }

    [Column("customer_id")]
    public long CustomerId { get; set; }

    [Required]
    [MaxLength(120)]
    [Column("name")]
    public string Name { get; set; } = string.Empty;

    [Required]
    [MaxLength(60)]
    [Column("status_label")]
    public string StatusLabel { get; set; } = string.Empty;

    [MaxLength(255)]
    [Column("summary")]
    public string? Summary { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(CustomerId))]
    public User? Customer { get; set; }
}
