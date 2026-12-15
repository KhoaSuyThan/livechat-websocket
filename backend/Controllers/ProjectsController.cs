using System.Security.Claims;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Controllers;

/// <summary>
/// API lay danh sach du an cua chinh khach hang dang dang nhap (loc theo JWT userId de khong lo thong tin)
/// </summary>
[Authorize]
[ApiController]
[Route("api/[controller]")]
public class ProjectsController : ControllerBase
{
    private readonly AppDbContext _db;

    public ProjectsController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet("mine")]
    public async Task<ActionResult<List<CustomerProjectDto>>> GetMyProjects()
    {
        var userId = long.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var projects = await _db.CustomerProjects
            .AsNoTracking()
            .Where(p => p.CustomerId == userId)
            .OrderBy(p => p.Id)
            .Select(p => new CustomerProjectDto(p.Id, p.Name, p.StatusLabel, p.Summary))
            .ToListAsync();

        return Ok(projects);
    }
}
