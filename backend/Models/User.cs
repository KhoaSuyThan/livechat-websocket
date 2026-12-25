using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LiveChat.Api.Models;

/// <summary>
/// Nguoi dung trong he thong (Khach hang hoac Nhan vien ho tro)
/// </summary>
[Table("users")]
public class User
{
    [Key]
    [Column("id")]
    public long Id { get; set; }

    [Required]
    [MaxLength(50)]
    [Column("username")]
    public string Username { get; set; } = string.Empty;

    [Required]
    [MaxLength(255)]
    [Column("password_hash")]
    public string PasswordHash { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    [Column("full_name")]
    public string FullName { get; set; } = string.Empty;

    [Required]
    [MaxLength(20)]
    [Column("role")]
    public string Role { get; set; } = UserRoles.Customer;

    [MaxLength(20)]
    [Column("department")]
    public string? Department { get; set; }

    [MaxLength(20)]
    [Column("phone")]
    public string? Phone { get; set; }

    [MaxLength(120)]
    [Column("email")]
    public string? Email { get; set; }

    [Column("is_online")]
    public bool IsOnline { get; set; } = false;

    [Column("avatar_data")]
    public byte[]? AvatarData { get; set; }

    [MaxLength(50)]
    [Column("avatar_content_type")]
    public string? AvatarContentType { get; set; }

    [Column("avatar_updated_at")]
    public DateTime? AvatarUpdatedAt { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public static class UserRoles
{
    public const string Customer = "CUSTOMER";
    public const string Agent = "AGENT";
}
