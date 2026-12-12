using System.Security.Claims;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Controllers;

[Authorize(Roles = UserRoles.Agent)]
[ApiController]
[Route("api/quick-replies")]
public class QuickRepliesController : ControllerBase
{
    private readonly AppDbContext _db;

    public QuickRepliesController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<ActionResult<List<QuickReplyDto>>> GetAll()
    {
        var items = await _db.QuickReplies
            .OrderBy(q => q.Shortcut)
            .AsNoTracking()
            .Select(q => new QuickReplyDto(q.Id, q.Shortcut, q.Title, q.Content, q.CreatedBy))
            .ToListAsync();

        return Ok(items);
    }

    [HttpPost]
    public async Task<ActionResult<QuickReplyDto>> Create([FromBody] CreateQuickReplyRequest request)
    {
        var userId = long.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var shortcut = request.Shortcut.Trim().ToLowerInvariant();
        if (!shortcut.StartsWith('/'))
        {
            shortcut = "/" + shortcut;
        }

        if (shortcut.Length < 2 || shortcut.Contains(' '))
        {
            return BadRequest(new { message = "Phím tắt phải bắt đầu bằng '/' và không chứa khoảng trắng." });
        }

        var exists = await _db.QuickReplies.AnyAsync(q => q.Shortcut.ToLower() == shortcut);
        if (exists)
        {
            return Conflict(new { message = $"Phím tắt '{shortcut}' đã tồn tại." });
        }

        var entity = new QuickReply
        {
            Shortcut = shortcut,
            Title = request.Title.Trim(),
            Content = request.Content.Trim(),
            CreatedBy = userId,
            CreatedAt = DateTime.UtcNow
        };

        _db.QuickReplies.Add(entity);
        await _db.SaveChangesAsync();

        return Ok(new QuickReplyDto(entity.Id, entity.Shortcut, entity.Title, entity.Content, entity.CreatedBy));
    }

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id)
    {
        var item = await _db.QuickReplies.FirstOrDefaultAsync(q => q.Id == id);
        if (item == null)
        {
            return NotFound();
        }

        _db.QuickReplies.Remove(item);
        await _db.SaveChangesAsync();
        return NoContent();
    }
}
