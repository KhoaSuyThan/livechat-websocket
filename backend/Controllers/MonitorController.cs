using LiveChat.Api.Data;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Controllers;

/// <summary>
/// API giam sat ket noi WebSocket thoi gian thuc tren Server (danh cho Nhan vien)
/// </summary>
[Authorize(Roles = UserRoles.Agent)]
[ApiController]
[Route("api/[controller]")]
public class MonitorController : ControllerBase
{
    private readonly ConnectionManager _connectionManager;
    private readonly AppDbContext _db;

    public MonitorController(ConnectionManager connectionManager, AppDbContext db)
    {
        _connectionManager = connectionManager;
        _db = db;
    }

    [HttpGet("connections")]
    public async Task<IActionResult> GetConnections()
    {
        var wsSnapshot = _connectionManager.GetMonitorSnapshot();
        var waitingCount = await _db.ChatSessions.CountAsync(s => s.Status == SessionStatuses.Waiting);
        var activeCount = await _db.ChatSessions.CountAsync(s => s.Status == SessionStatuses.Active);
        var closedCount = await _db.ChatSessions.CountAsync(s => s.Status == SessionStatuses.Closed);
        var totalMessages = await _db.Messages.CountAsync();

        return Ok(new
        {
            websocket = wsSnapshot,
            stats = new
            {
                waitingSessions = waitingCount,
                activeSessions = activeCount,
                closedSessions = closedCount,
                totalMessages
            }
        });
    }
}
