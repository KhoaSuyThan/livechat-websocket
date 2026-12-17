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
    private readonly RoundRobinAssignerService _assigner;

    public SessionsController(
        AppDbContext db,
        ConnectionManager connectionManager,
        AutoReplyBotService botService,
        RoundRobinAssignerService assigner)
    {
        _db = db;
        _connectionManager = connectionManager;
        _botService = botService;
        _assigner = assigner;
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
            // Moi nhan vien chi thay cac phien duoc phan cong (Round-Robin) cho minh
            query = query.Where(s => s.AgentId == userId);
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

        var department = SupportDepartments.TryNormalize(request?.Department);
        var projectName = SupportProjects.Normalize(request?.ProjectName);

        var session = new ChatSession
        {
            CustomerId = userId,
            Status = SessionStatuses.Waiting,
            Department = department,
            ProjectName = projectName,
            BotActive = true,
            CreatedAt = DateTime.UtcNow
        };

        // Neu khach chon phong ban ngay khi tao phien -> phan cong Round-Robin luon
        User? assignedAgent = null;
        if (department != null)
        {
            assignedAgent = await _assigner.SelectNextAgentAsync(_db, department);
            if (assignedAgent != null)
            {
                session.AgentId = assignedAgent.Id;
                session.Status = SessionStatuses.Active;
            }
        }

        _db.ChatSessions.Add(session);
        await _db.SaveChangesAsync();

        Message? lastCreatedMsg = null;
        var botUser = await _db.Users.FirstOrDefaultAsync(u => u.Username == AutoReplyBotService.BotUsername);

        if (botUser != null && string.IsNullOrWhiteSpace(request?.InitialMessage))
        {
            var welcomeContent = assignedAgent != null && department != null
                ? _botService.GetAssignedConfirmationMessage(assignedAgent.FullName, department, projectName)
                : _botService.GetWelcomeMessage(fullName, department, projectName);

            var botWelcome = new Message
            {
                SessionId = session.Id,
                SenderId = botUser.Id,
                Content = welcomeContent,
                MsgType = MessageTypes.Text,
                Status = MessageStatuses.Delivered,
                CreatedAt = DateTime.UtcNow
            };
            _db.Messages.Add(botWelcome);
            lastCreatedMsg = botWelcome;
        }

        if (assignedAgent != null && department != null)
        {
            var projectSuffix = !string.IsNullOrWhiteSpace(projectName) ? $" · Dự án: {projectName}" : string.Empty;
            var sysMsg = new Message
            {
                SessionId = session.Id,
                SenderId = userId,
                Content = $"Hệ thống đã phân công {assignedAgent.FullName} ({SupportDepartments.GetDisplayName(department)}){projectSuffix}. Chatbot vẫn hỗ trợ cho tới khi nhân viên nhắn tin đầu tiên.",
                MsgType = MessageTypes.System,
                Status = MessageStatuses.Sent,
                CreatedAt = DateTime.UtcNow.AddMilliseconds(20)
            };
            _db.Messages.Add(sysMsg);
            lastCreatedMsg = sysMsg;
        }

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
                CreatedAt = DateTime.UtcNow.AddMilliseconds(30)
            };
            _db.Messages.Add(initMsg);
            lastCreatedMsg = initMsg;

            if (botUser != null)
            {
                var customerProjects = await _db.CustomerProjects
                    .AsNoTracking()
                    .Where(p => p.CustomerId == userId)
                    .OrderBy(p => p.Id)
                    .ToListAsync();

                var botReplyText = await _botService.GenerateReplyAsync(
                    request.InitialMessage,
                    department,
                    projectName,
                    customerProjects);

                var botReply = new Message
                {
                    SessionId = session.Id,
                    SenderId = botUser.Id,
                    Content = botReplyText,
                    MsgType = MessageTypes.Text,
                    Status = MessageStatuses.Delivered,
                    CreatedAt = DateTime.UtcNow.AddMilliseconds(60)
                };
                _db.Messages.Add(botReply);
                lastCreatedMsg = botReply;
            }
        }

        await _db.SaveChangesAsync();

        await _db.Entry(session).Reference(s => s.Customer).LoadAsync();
        if (session.AgentId.HasValue)
        {
            await _db.Entry(session).Reference(s => s.Agent).LoadAsync();
        }
        var dto = MapToSessionDto(session, lastCreatedMsg);

        if (assignedAgent != null && department != null)
        {
            await NotifyAssignedAgentAsync(session, dto, assignedAgent, fullName, NotificationTypes.SessionAssigned, null);
        }

        return Ok(dto);
    }

    /// <summary>
    /// Khach hang chon phong ban (PM/BA/DEV/QA) ngay trong khung chat -> tu dong Round-Robin phan cong nhan vien
    /// </summary>
    [HttpPost("{id:long}/assign")]
    public async Task<ActionResult<SessionDto>> AssignDepartment(long id, [FromBody] AssignSessionRequest request)
    {
        var (userId, role, fullName) = GetCurrentUser();
        if (role != UserRoles.Customer)
        {
            return Forbid();
        }

        var targetDept = SupportDepartments.TryNormalize(request.Department);
        if (targetDept == null)
        {
            return BadRequest(new { message = "Phòng ban không hợp lệ (chỉ hỗ trợ PM, BA, DEV, QA)." });
        }

        var session = await _db.ChatSessions
            .Include(s => s.Customer)
            .Include(s => s.Agent)
            .FirstOrDefaultAsync(s => s.Id == id);

        if (session == null) return NotFound();
        if (session.CustomerId != userId) return Forbid();
        if (session.Status == SessionStatuses.Closed)
        {
            return BadRequest(new { message = "Phiên chat đã đóng, vui lòng mở cuộc trò chuyện mới." });
        }

        var normalizedProject = SupportProjects.Normalize(request.ProjectName);
        if (!string.IsNullOrWhiteSpace(normalizedProject))
        {
            session.ProjectName = normalizedProject;
        }

        // Neu phien da phan cong dung phong ban nay va da co nhan vien -> tra ve luon
        if (session.AgentId.HasValue && string.Equals(session.Department, targetDept, StringComparison.OrdinalIgnoreCase))
        {
            var currentLast = await _db.Messages
                .Where(m => m.SessionId == session.Id)
                .OrderByDescending(m => m.Id)
                .FirstOrDefaultAsync();
            return Ok(MapToSessionDto(session, currentLast));
        }

        var assignedAgent = await _assigner.SelectNextAgentAsync(_db, targetDept, excludeAgentId: session.AgentId);
        if (assignedAgent == null)
        {
            return BadRequest(new { message = "Hiện chưa có nhân viên khả dụng trong phòng ban này." });
        }

        session.Department = targetDept;
        session.AgentId = assignedAgent.Id;
        session.Agent = assignedAgent;
        session.Status = SessionStatuses.Active;
        session.BotActive = true;

        var projectSuffix = !string.IsNullOrWhiteSpace(session.ProjectName) ? $" · Dự án: {session.ProjectName}" : string.Empty;
        var sysMsg = new Message
        {
            SessionId = session.Id,
            SenderId = userId,
            Content = $"Đã phân công {assignedAgent.FullName} ({SupportDepartments.GetDisplayName(targetDept)}){projectSuffix}.",
            MsgType = MessageTypes.System,
            Status = MessageStatuses.Sent,
            CreatedAt = DateTime.UtcNow
        };
        _db.Messages.Add(sysMsg);
        Message lastCreatedMsg = sysMsg;

        Message? botMsg = null;
        var botUser = await _db.Users.FirstOrDefaultAsync(u => u.Username == AutoReplyBotService.BotUsername);
        if (botUser != null)
        {
            botMsg = new Message
            {
                SessionId = session.Id,
                SenderId = botUser.Id,
                Content = _botService.GetAssignedConfirmationMessage(assignedAgent.FullName, targetDept, session.ProjectName),
                MsgType = MessageTypes.Text,
                Status = MessageStatuses.Delivered,
                CreatedAt = DateTime.UtcNow.AddMilliseconds(40)
            };
            _db.Messages.Add(botMsg);
            lastCreatedMsg = botMsg;
        }

        await _db.SaveChangesAsync();

        var dto = MapToSessionDto(session, lastCreatedMsg);
        var sysMsgDto = MapToMessageDto(sysMsg, fullName, role);
        var botMsgDto = botMsg != null && botUser != null
            ? ChatDtoMapper.ToMessageDto(botMsg, null, botUser.FullName, "BOT")
            : null;

        var assignedPacket = new ChatPacket
        {
            Type = PacketTypes.SessionAssigned,
            SessionId = session.Id,
            SenderId = userId,
            SenderName = fullName,
            ServerMsgId = lastCreatedMsg.Id,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(
                new { session = dto, systemMessage = sysMsgDto, botMessage = botMsgDto }, JsonOptions)
        };

        await _connectionManager.SendToUserAsync(session.CustomerId, assignedPacket);
        await NotifyAssignedAgentAsync(session, dto, assignedAgent, fullName, NotificationTypes.SessionAssigned, assignedPacket);

        return Ok(dto);
    }

    /// <summary>
    /// Cap nhat du an lien quan cho phien chat (khi khach chon du an trong khung chat)
    /// </summary>
    [HttpPost("{id:long}/project")]
    public async Task<ActionResult<SessionDto>> UpdateProject(long id, [FromBody] UpdateSessionProjectRequest request)
    {
        var (userId, _, fullName) = GetCurrentUser();
        var session = await _db.ChatSessions
            .Include(s => s.Customer)
            .Include(s => s.Agent)
            .FirstOrDefaultAsync(s => s.Id == id);

        if (session == null) return NotFound();
        if (session.CustomerId != userId && session.AgentId != userId) return Forbid();
        if (session.Status == SessionStatuses.Closed)
        {
            return BadRequest(new { message = "Không thể cập nhật dự án cho phiên đã đóng." });
        }

        var normalized = SupportProjects.Normalize(request.ProjectName);
        if (string.IsNullOrWhiteSpace(normalized))
        {
            return BadRequest(new { message = "Tên dự án không được để trống." });
        }

        session.ProjectName = normalized;
        await _db.SaveChangesAsync();

        var lastMsg = await _db.Messages
            .Where(m => m.SessionId == session.Id)
            .OrderByDescending(m => m.Id)
            .FirstOrDefaultAsync();
        var dto = MapToSessionDto(session, lastMsg);

        var updatedPacket = new ChatPacket
        {
            Type = PacketTypes.SessionUpdated,
            SessionId = session.Id,
            SenderId = userId,
            SenderName = fullName,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new { session = dto }, JsonOptions)
        };

        await _connectionManager.SendToUserAsync(session.CustomerId, updatedPacket);
        if (session.AgentId.HasValue)
        {
            await _connectionManager.SendToUserAsync(session.AgentId.Value, updatedPacket);
        }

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

        var targetDept = SupportDepartments.TryNormalize(request.Department);
        if (targetDept == null)
        {
            return BadRequest(new { message = "Phòng ban không hợp lệ (chỉ hỗ trợ PM, BA, DEV, QA)." });
        }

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

        var previousAgentId = session.AgentId;
        var isSameDepartment = string.Equals(session.Department, targetDept, StringComparison.OrdinalIgnoreCase);
        var nextAgent = await _assigner.SelectNextAgentAsync(_db, targetDept, excludeAgentId: previousAgentId);
        if (nextAgent == null)
        {
            return BadRequest(new
            {
                message = isSameDepartment
                    ? "Phòng ban này chỉ có 1 nhân viên nên không thể chuyển cho người khác cùng bộ phận."
                    : "Hiện chưa có nhân viên khả dụng trong phòng ban đích."
            });
        }

        session.Department = targetDept;
        session.AgentId = nextAgent.Id;
        session.Agent = nextAgent;
        session.Status = SessionStatuses.Active;
        session.BotActive = true;

        var sysContent = isSameDepartment
            ? $"Nhân viên {fullName} đã bàn giao phiên hỗ trợ trong cùng bộ phận {SupportDepartments.GetDisplayName(targetDept)} cho {nextAgent.FullName}."
            : $"Nhân viên {fullName} đã chuyển phiên hỗ trợ sang bộ phận {SupportDepartments.GetDisplayName(targetDept)} — phân công cho {nextAgent.FullName}.";

        var sysMsg = new Message
        {
            SessionId = session.Id,
            SenderId = userId,
            Content = sysContent,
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
        if (previousAgentId.HasValue && previousAgentId.Value != nextAgent.Id)
        {
            await _connectionManager.SendToUserAsync(previousAgentId.Value, transferPacket);
        }

        await NotifyAssignedAgentAsync(
            session,
            dto,
            nextAgent,
            session.Customer?.FullName ?? "Khách hàng",
            NotificationTypes.SessionTransferred,
            transferPacket);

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

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> DeleteSession(long id)
    {
        var (userId, _, _) = GetCurrentUser();
        var session = await _db.ChatSessions.FirstOrDefaultAsync(s => s.Id == id);
        if (session == null)
        {
            return NotFound(new { message = "Không tìm thấy phiên hỗ trợ." });
        }

        // Chi cho phep khach hang chu phien hoac nhan vien phu trach xoa phien
        if (session.CustomerId != userId && session.AgentId != userId)
        {
            return Forbid();
        }

        var customerId = session.CustomerId;
        var agentId = session.AgentId;

        // Xoa sach cac ban ghi phu thuoc theo thu tu tranh loi khoa ngoai
        var notifications = await _db.Notifications.Where(n => n.SessionId == id).ToListAsync();
        if (notifications.Count > 0) _db.Notifications.RemoveRange(notifications);

        var msgIds = await _db.Messages.Where(m => m.SessionId == id).Select(m => m.Id).ToListAsync();
        if (msgIds.Count > 0)
        {
            var reactions = await _db.MessageReactions.Where(r => msgIds.Contains(r.MessageId)).ToListAsync();
            if (reactions.Count > 0) _db.MessageReactions.RemoveRange(reactions);

            // Go lien ket reply_to_msg_id truoc khi xoa messages
            var replyMsgs = await _db.Messages.Where(m => m.SessionId == id && m.ReplyToMsgId != null).ToListAsync();
            foreach (var rm in replyMsgs) rm.ReplyToMsgId = null;
            if (replyMsgs.Count > 0) await _db.SaveChangesAsync();

            var messages = await _db.Messages.Where(m => m.SessionId == id).ToListAsync();
            _db.Messages.RemoveRange(messages);
        }

        var attachments = await _db.Attachments.Where(a => a.SessionId == id).ToListAsync();
        if (attachments.Count > 0) _db.Attachments.RemoveRange(attachments);

        _db.ChatSessions.Remove(session);
        await _db.SaveChangesAsync();

        // Dong bo real-time xoa phien sang ca 2 phia
        var deletedPacket = new ChatPacket
        {
            Type = PacketTypes.SessionDeleted,
            SessionId = id,
            SenderId = userId,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new { sessionId = id }, JsonOptions)
        };

        await _connectionManager.SendToUserAsync(customerId, deletedPacket);
        if (agentId.HasValue && agentId.Value != customerId)
        {
            await _connectionManager.SendToUserAsync(agentId.Value, deletedPacket);
        }

        return Ok(new { sessionId = id, message = "Đã xóa phiên hỗ trợ." });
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

    /// <summary>
    /// Luu Notification vao PostgreSQL va day goi tin WebSocket toi nhan vien duoc phan cong
    /// </summary>
    private async Task NotifyAssignedAgentAsync(
        ChatSession session,
        SessionDto sessionDto,
        User assignedAgent,
        string customerName,
        string notifType,
        ChatPacket? sessionEventPacket)
    {
        var deptShort = SupportDepartments.Normalize(session.Department);
        var projectPart = !string.IsNullOrWhiteSpace(session.ProjectName)
            ? $" · Dự án: {session.ProjectName}"
            : string.Empty;

        var title = notifType == NotificationTypes.SessionTransferred
            ? $"Chuyển phiên #{session.Id} sang {deptShort}"
            : $"Phiên hỗ trợ mới #{session.Id} ({deptShort})";

        var body = notifType == NotificationTypes.SessionTransferred
            ? $"Khách hàng {customerName}{projectPart} vừa được chuyển cho bạn."
            : $"Khách hàng {customerName}{projectPart} đang chờ bạn vào trả lời.";

        var notification = new Notification
        {
            UserId = assignedAgent.Id,
            SessionId = session.Id,
            Type = notifType,
            Title = title,
            Body = body,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        };
        _db.Notifications.Add(notification);
        await _db.SaveChangesAsync();

        if (sessionEventPacket != null)
        {
            await _connectionManager.SendToUserAsync(assignedAgent.Id, sessionEventPacket);
        }
        else
        {
            var assignedPacket = new ChatPacket
            {
                Type = PacketTypes.SessionAssigned,
                SessionId = session.Id,
                SenderId = session.CustomerId,
                SenderName = customerName,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(new { session = sessionDto }, JsonOptions)
            };
            await _connectionManager.SendToUserAsync(assignedAgent.Id, assignedPacket);
        }

        var notifDto = new NotificationDto(
            notification.Id,
            notification.SessionId,
            notification.Type,
            notification.Title,
            notification.Body,
            notification.IsRead,
            notification.CreatedAt);

        var notifPacket = new ChatPacket
        {
            Type = PacketTypes.NotificationNew,
            SessionId = session.Id,
            SenderId = session.CustomerId,
            SenderName = customerName,
            Timestamp = notification.CreatedAt,
            Payload = JsonSerializer.SerializeToElement(notifDto, JsonOptions)
        };
        await _connectionManager.SendToUserAsync(assignedAgent.Id, notifPacket);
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
        s.Department,
        s.ProjectName,
        s.BotActive
    );

    private static MessageDto MapToMessageDto(Message m, string senderName, string senderRole) =>
        ChatDtoMapper.ToMessageDto(m, null, senderName, senderRole);
}
