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

    [MaxLength(20)]
    [Column("department")]
    public string? Department { get; set; }

    [MaxLength(120)]
    [Column("project_name")]
    public string? ProjectName { get; set; }

    [Column("bot_active")]
    public bool BotActive { get; set; } = true;

    [Column("queued_at")]
    public DateTime? QueuedAt { get; set; }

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

public static class SupportDepartments
{
    public const string Dev = "DEV";
    public const string Ba = "BA";
    public const string Pm = "PM";
    public const string Qa = "QA";

    public static string? TryNormalize(string? department)
    {
        if (string.IsNullOrWhiteSpace(department)) return null;
        return department.Trim().ToUpperInvariant() switch
        {
            Dev => Dev,
            Ba => Ba,
            Pm => Pm,
            Qa => Qa,
            _ => null
        };
    }

    public static string Normalize(string? department) => TryNormalize(department) ?? Dev;

    public static string GetDisplayName(string? department) => TryNormalize(department) switch
    {
        Dev => "Kỹ thuật (Dev - Sửa lỗi/Hệ thống)",
        Ba => "Phân tích nghiệp vụ (BA - Tính năng)",
        Pm => "Quản lý dự án (PM - Báo giá & Tiến độ)",
        Qa => "Kiểm thử chất lượng (QA - Báo lỗi/UAT)",
        _ => "Chưa chọn phòng ban"
    };
}

/// <summary>
/// Danh sach du an mau cua khach hang trong mo hinh cong ty IT Outsource
/// </summary>
public static class SupportProjects
{
    public static readonly string[] DefaultProjects =
    {
        "Web E-Commerce (Bán hàng)",
        "App Mobile (iOS / Android)",
        "Hệ thống CRM / Quản trị nội bộ",
        "Dự án mới / Tư vấn làm Web-App"
    };

    public static string? Normalize(string? projectName)
    {
        if (string.IsNullOrWhiteSpace(projectName)) return null;
        var trimmed = projectName.Trim();
        return trimmed.Length > 120 ? trimmed[..120] : trimmed;
    }
}
