using System.Security.Claims;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Controllers;

/// <summary>
/// REST API quan ly thong bao cho Nhan vien (luu PostgreSQL, dong bo voi nut Chuong tren Header)
/// </summary>
[Authorize]
[ApiController]
[Route("api/[controller]")]
public class NotificationsController : ControllerBase
{
    private readonly AppDbContext _db;

    public NotificationsController(AppDbContext db)
    {
        _db = db;
    }

    private long GetCurrentUserId() => long.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    [HttpGet]
    public async Task<ActionResult<NotificationListResponse>> GetNotifications([FromQuery] int limit = 30)
    {
        var userId = GetCurrentUserId();
        var safeLimit = Math.Clamp(limit, 1, 100);

        var unreadCount = await _db.Notifications
            .CountAsync(n => n.UserId == userId && !n.IsRead);

        var items = await _db.Notifications
            .AsNoTracking()
            .Where(n => n.UserId == userId)
            .OrderByDescending(n => n.CreatedAt)
            .Take(safeLimit)
            .Select(n => new NotificationDto(
                n.Id,
                n.SessionId,
                n.Type,
                n.Title,
                n.Body,
                n.IsRead,
                n.CreatedAt))
            .ToListAsync();

        return Ok(new NotificationListResponse(unreadCount, items));
    }

    [HttpPost("{id:long}/read")]
    public async Task<IActionResult> MarkAsRead(long id)
    {
        var userId = GetCurrentUserId();
        var updated = await _db.Notifications
            .Where(n => n.Id == id && n.UserId == userId && !n.IsRead)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));

        return Ok(new { updated = updated > 0 });
    }

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllAsRead()
    {
        var userId = GetCurrentUserId();
        var updated = await _db.Notifications
            .Where(n => n.UserId == userId && !n.IsRead)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));

        return Ok(new { updated });
    }
}
