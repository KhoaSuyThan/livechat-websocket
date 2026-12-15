using System.Security.Claims;
using System.Text.Json;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public class SessionsController : ControllerBase
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly AppDbContext _db;
    private readonly ConnectionManager _connectionManager;
    private readonly AutoReplyBotService _botService;

    public SessionsController(AppDbContext db, ConnectionManager connectionManager, AutoReplyBotService botService)
    {
        _db = db;
        _connectionManager = connectionManager;
        _botService = botService;
    }

    private (long UserId, string Role, string FullName) GetCurrentUser()
    {
        var userId = long.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var role = User.FindFirstValue(ClaimTypes.Role) ?? UserRoles.Customer;
        var fullName = User.FindFirstValue("fullName") ?? "User";
        return (userId, role, fullName);
    }

    [HttpGet]
    public async Task<ActionResult<List<SessionDto>>> GetSessions()
    {
        var (userId, role, _) = GetCurrentUser();

        var query = _db.ChatSessions
            .Include(s => s.Customer)
            .Include(s => s.Agent)
            .AsQueryable();

        if (role == UserRoles.Agent)
        {
            // Nhan vien thay tat ca phien dang cho (WAITING) va cac phien minh phu trach (ACTIVE/CLOSED)
            query = query.Where(s => s.Status == SessionStatuses.Waiting || s.AgentId == userId);
        }
        else
        {
            query = query.Where(s => s.CustomerId == userId);
        }

        var sessions = await query
            .OrderByDescending(s => s.CreatedAt)
            .ToListAsync();

        var sessionIds = sessions.Select(s => s.Id).ToList();
        var latestMessages = await _db.ChatSessions
            .Where(s => sessionIds.Contains(s.Id))
            .Select(s => _db.Messages
                .Where(m => m.SessionId == s.Id)
                .OrderByDescending(m => m.Id)
                .FirstOrDefault())
            .Where(m => m != null)
            .ToDictionaryAsync(m => m!.SessionId, m => m!);

        var result = sessions.Select(s =>
        {
            latestMessages.TryGetValue(s.Id, out var lastMsg);
            return MapToSessionDto(s, lastMsg);
        }).ToList();

        return Ok(result);
    }

    [HttpPost]
    public async Task<ActionResult<SessionDto>> CreateSession([FromBody] CreateSessionRequest? request)
    {
        var (userId, role, fullName) = GetCurrentUser();
        if (role != UserRoles.Customer)
        {
            return Forbid();
        }

        // Neu khach hang da co phien dang mo (WAITING hoac ACTIVE), tra ve phien do de tranh tao rac
        var existing = await _db.ChatSessions
            .Include(s => s.Customer)
            .Include(s => s.Agent)
            .FirstOrDefaultAsync(s => s.CustomerId == userId && s.Status != SessionStatuses.Closed);

        if (existing != null)
        {
            var lastMsg = await _db.Messages
                .Where(m => m.SessionId == existing.Id)
                .OrderByDescending(m => m.Id)
                .FirstOrDefaultAsync();
            return Ok(MapToSessionDto(existing, lastMsg));
        }

        var department = SupportDepartments.Normalize(request?.Department);

        var session = new ChatSession
        {
            CustomerId = userId,
            Status = SessionStatuses.Waiting,
            Department = department,
            CreatedAt = DateTime.UtcNow
        };
        _db.ChatSessions.Add(session);
        await _db.SaveChangesAsync();

        Message? lastCreatedMsg = null;
        var sysMsg = new Message
        {
            SessionId = session.Id,
            SenderId = userId,
            Content = $"{fullName} đã mở yêu cầu hỗ trợ bộ phận {SupportDepartments.GetDisplayName(department)}. Đang chờ nhân viên tiếp nhận...",
            MsgType = MessageTypes.System,
            Status = MessageStatuses.Sent,
            CreatedAt = DateTime.UtcNow
        };
        _db.Messages.Add(sysMsg);
        lastCreatedMsg = sysMsg;

        if (!string.IsNullOrWhiteSpace(request?.InitialMessage))
        {
            var initMsg = new Message
            {
                SessionId = session.Id,
                SenderId = userId,
                ClientMsgId = Guid.NewGuid().ToString("N"),
                Content = request.InitialMessage.Trim(),
                MsgType = MessageTypes.Text,
                Status = MessageStatuses.Sent,
                CreatedAt = DateTime.UtcNow
            };
            _db.Messages.Add(initMsg);
            lastCreatedMsg = initMsg;
        }

        // Tu dong gui loi chao cua Auto-Reply Bot khi phien moi mo o trang thai WAITING
        var botUser = await _db.Users.FirstOrDefaultAsync(u => u.Username == AutoReplyBotService.BotUsername);
        if (botUser != null)
        {
            var botContent = !string.IsNullOrWhiteSpace(request?.InitialMessage)
                ? _botService.GenerateReply(request.InitialMessage, department)
                : _botService.GetWelcomeMessage(fullName, department);

            var botWelcome = new Message
            {
                SessionId = session.Id,
                SenderId = botUser.Id,
                Content = botContent,
                MsgType = MessageTypes.Text,
                Status = MessageStatuses.Delivered,
                CreatedAt = DateTime.UtcNow.AddMilliseconds(50)
            };
            _db.Messages.Add(botWelcome);
            lastCreatedMsg = botWelcome;
        }

        await _db.SaveChangesAsync();

        await _db.Entry(session).Reference(s => s.Customer).LoadAsync();
        var dto = MapToSessionDto(session, lastCreatedMsg);

        // Thong bao real-time toi tat ca Nhan vien dang online co khach hang moi trong hang doi
        var packet = new ChatPacket
        {
            Type = PacketTypes.SessionCreated,
            SessionId = session.Id,
            SenderId = userId,
            SenderName = fullName,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(dto, JsonOptions)
        };
        await _connectionManager.BroadcastToRoleAsync(UserRoles.Agent, packet);

        return Ok(dto);
    }

    [HttpPost("{id:long}/accept")]
    public async Task<ActionResult<SessionDto>> AcceptSession(long id)
    {
        var (userId, role, fullName) = GetCurrentUser();
        if (role != UserRoles.Agent)
        {
            return Forbid();
        }

        // Cap nhat atomic de tranh 2 nhan vien cung nhan 1 phien trong hang doi
        var updatedRows = await _db.ChatSessions
            .Where(s => s.Id == id && s.Status == SessionStatuses.Waiting && s.AgentId == null)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(s => s.AgentId, userId)
                .SetProperty(s => s.Status, SessionStatuses.Active));

        if (updatedRows == 0)
        {
            return Conflict(new { message = "Phiên chat không tồn tại hoặc đã được nhân viên khác tiếp nhận." });
        }

        var session = await _db.ChatSessions
            .Include(s => s.Customer)
            .Include(s => s.Agent)
            .FirstAsync(s => s.Id == id);

        var sysMsg = new Message
        {
            SessionId = session.Id,
            SenderId = userId,
            Content = $"Nhân viên {fullName} đã tiếp nhận phiên hỗ trợ.",
            MsgType = MessageTypes.System,
            Status = MessageStatuses.Sent,
            CreatedAt = DateTime.UtcNow
        };
        _db.Messages.Add(sysMsg);
        await _db.SaveChangesAsync();

        var dto = MapToSessionDto(session, sysMsg);
        var sysMsgDto = MapToMessageDto(sysMsg, fullName, role);

        var acceptedPacket = new ChatPacket
        {
            Type = PacketTypes.SessionAccepted,
            SessionId = session.Id,
            SenderId = userId,
            SenderName = fullName,
            ServerMsgId = sysMsg.Id,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new { session = dto, systemMessage = sysMsgDto }, JsonOptions)
        };

        await _connectionManager.SendToUserAsync(session.CustomerId, acceptedPacket);
        await _connectionManager.BroadcastToRoleAsync(UserRoles.Agent, acceptedPacket);

        return Ok(dto);
    }

    [HttpPost("{id:long}/transfer")]
    public async Task<ActionResult<SessionDto>> TransferSession(long id, [FromBody] TransferSessionRequest request)
    {
        var (userId, role, fullName) = GetCurrentUser();
        if (role != UserRoles.Agent)
        {
            return Forbid();
        }

        var targetDept = SupportDepartments.Normalize(request.Department);

        var session = await _db.ChatSessions
            .Include(s => s.Customer)
            .Include(s => s.Agent)
            .FirstOrDefaultAsync(s => s.Id == id);

        if (session == null)
        {
            return NotFound();
        }

        if (session.Status == SessionStatuses.Closed)
        {
            return BadRequest(new { message = "Không thể chuyển bộ phận cho phiên đã đóng." });
        }

        if (session.Status == SessionStatuses.Active && session.AgentId != userId)
        {
            return Forbid();
        }

        if (string.Equals(session.Department, targetDept, StringComparison.OrdinalIgnoreCase) &&
            session.Status == SessionStatuses.Waiting)
        {
            return BadRequest(new { message = "Phiên chat hiện đã nằm trong hàng đợi của bộ phận này." });
        }

        session.Department = targetDept;
        session.AgentId = null;
        session.Agent = null;
        session.Status = SessionStatuses.Waiting;

        var sysMsg = new Message
        {
            SessionId = session.Id,
            SenderId = userId,
            Content = $"Nhân viên {fullName} đã chuyển phiên hỗ trợ sang bộ phận {SupportDepartments.GetDisplayName(targetDept)}. Đang chờ nhân viên bộ phận mới tiếp nhận...",
            MsgType = MessageTypes.System,
            Status = MessageStatuses.Sent,
            CreatedAt = DateTime.UtcNow
        };
        _db.Messages.Add(sysMsg);
        await _db.SaveChangesAsync();

        var dto = MapToSessionDto(session, sysMsg);
        var sysMsgDto = MapToMessageDto(sysMsg, fullName, role);

        var transferPacket = new ChatPacket
        {
            Type = PacketTypes.SessionTransferred,
            SessionId = session.Id,
            SenderId = userId,
            SenderName = fullName,
            ServerMsgId = sysMsg.Id,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new { session = dto, systemMessage = sysMsgDto }, JsonOptions)
        };

        await _connectionManager.SendToUserAsync(session.CustomerId, transferPacket);
        await _connectionManager.BroadcastToRoleAsync(UserRoles.Agent, transferPacket);

        return Ok(dto);
    }

    [HttpPost("{id:long}/close")]
    public async Task<ActionResult<SessionDto>> CloseSession(long id)
    {
        var (userId, role, fullName) = GetCurrentUser();
        var session = await _db.ChatSessions
            .Include(s => s.Customer)
            .Include(s => s.Agent)
            .FirstOrDefaultAsync(s => s.Id == id);

        if (session == null)
        {
            return NotFound();
        }

        if (session.CustomerId != userId && session.AgentId != userId)
        {
            return Forbid();
        }

        if (session.Status == SessionStatuses.Closed)
        {
            return Ok(MapToSessionDto(session, null));
        }

        session.Status = SessionStatuses.Closed;
        session.ClosedAt = DateTime.UtcNow;

        var sysMsg = new Message
        {
            SessionId = session.Id,
            SenderId = userId,
            Content = $"Phiên hỗ trợ đã được đóng bởi {fullName}.",
            MsgType = MessageTypes.System,
            Status = MessageStatuses.Sent,
            CreatedAt = DateTime.UtcNow
        };
        _db.Messages.Add(sysMsg);
        await _db.SaveChangesAsync();

        var dto = MapToSessionDto(session, sysMsg);
        var sysMsgDto = MapToMessageDto(sysMsg, fullName, role);

        var closedPacket = new ChatPacket
        {
            Type = PacketTypes.SessionClosed,
            SessionId = session.Id,
            SenderId = userId,
            SenderName = fullName,
            ServerMsgId = sysMsg.Id,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new { session = dto, systemMessage = sysMsgDto }, JsonOptions)
        };

        await _connectionManager.SendToUserAsync(session.CustomerId, closedPacket);
        if (session.AgentId.HasValue)
        {
            await _connectionManager.SendToUserAsync(session.AgentId.Value, closedPacket);
        }
        else
        {
            await _connectionManager.BroadcastToRoleAsync(UserRoles.Agent, closedPacket);
        }

        return Ok(dto);
    }

    [HttpPost("{id:long}/rating")]
    public async Task<ActionResult<SessionDto>> RateSession(long id, [FromBody] RateSessionRequest request)
    {
        var (userId, role, fullName) = GetCurrentUser();
        if (role != UserRoles.Customer)
        {
            return Forbid();
        }

        var session = await _db.ChatSessions
            .Include(s => s.Customer)
            .Include(s => s.Agent)
            .FirstOrDefaultAsync(s => s.Id == id);

        if (session == null)
        {
            return NotFound();
        }

        if (session.CustomerId != userId)
        {
            return Forbid();
        }

        if (session.Status != SessionStatuses.Closed)
        {
            return BadRequest(new { message = "Chỉ có thể đánh giá sau khi phiên hỗ trợ đã đóng." });
        }

        session.Rating = request.Rating;
        session.RatingComment = string.IsNullOrWhiteSpace(request.Comment)
            ? null
            : request.Comment.Trim();
        await _db.SaveChangesAsync();

        var lastMsg = await _db.Messages
            .Where(m => m.SessionId == session.Id)
            .OrderByDescending(m => m.Id)
            .FirstOrDefaultAsync();

        var dto = MapToSessionDto(session, lastMsg);

        // Thong bao real-time cho Nhan vien khi Khach hang gui danh gia CSAT
        var ratedPacket = new ChatPacket
        {
            Type = PacketTypes.SessionRated,
            SessionId = session.Id,
            SenderId = userId,
            SenderName = fullName,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(dto, JsonOptions)
        };

        await _connectionManager.SendToUserAsync(session.CustomerId, ratedPacket);
        if (session.AgentId.HasValue)
        {
            await _connectionManager.SendToUserAsync(session.AgentId.Value, ratedPacket);
        }

        return Ok(dto);
    }

    [HttpGet("{id:long}/messages")]
    public async Task<ActionResult<List<MessageDto>>> GetMessages(long id, [FromQuery] long afterId = 0)
    {
        var (userId, role, _) = GetCurrentUser();
        var session = await _db.ChatSessions.FirstOrDefaultAsync(s => s.Id == id);
        if (session == null)
        {
            return NotFound();
        }

        var canView = session.CustomerId == userId ||
                      session.AgentId == userId ||
                      (role == UserRoles.Agent && session.Status == SessionStatuses.Waiting);

        if (!canView)
        {
            return Forbid();
        }

        var baseQuery = _db.Messages
            .Where(m => m.SessionId == id && m.Id > afterId)
            .OrderBy(m => m.Id);

        var messages = await ChatDtoMapper.LoadMessageDtosAsync(_db, baseQuery);
        return Ok(messages);
    }

    private SessionDto MapToSessionDto(ChatSession s, Message? lastMsg) => new(
        s.Id,
        s.CustomerId,
        s.Customer?.FullName ?? "Khách hàng",
        _connectionManager.IsUserOnline(s.CustomerId),
        s.AgentId,
        s.Agent?.FullName,
        s.AgentId.HasValue && _connectionManager.IsUserOnline(s.AgentId.Value),
        s.Status,
        s.CreatedAt,
        s.ClosedAt,
        ChatDtoMapper.FormatLastMessagePreview(lastMsg),
        lastMsg?.CreatedAt,
        s.Rating,
        s.RatingComment,
        ChatDtoMapper.BuildAvatarUrl(s.CustomerId, s.Customer?.AvatarUpdatedAt),
        s.AgentId.HasValue ? ChatDtoMapper.BuildAvatarUrl(s.AgentId.Value, s.Agent?.AvatarUpdatedAt) : null,
        s.Department
    );

    private static MessageDto MapToMessageDto(Message m, string senderName, string senderRole) =>
        ChatDtoMapper.ToMessageDto(m, null, senderName, senderRole);
}
