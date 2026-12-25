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
    private readonly SessionQueueService _queueService;

    public SessionsController(
        AppDbContext db,
        ConnectionManager connectionManager,
        AutoReplyBotService botService,
        RoundRobinAssignerService assigner,
        SessionQueueService queueService)
    {
        _db = db;
        _connectionManager = connectionManager;
        _botService = botService;
        _assigner = assigner;
        _queueService = queueService;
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
            var agentDept = await _db.Users
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => u.Department)
                .FirstOrDefaultAsync();

            // Nhan vien thay cac phien cua minh + hang doi FIFO (WAITING) cung phong ban
            query = query.Where(s =>
                s.AgentId == userId ||
                (s.Status == SessionStatuses.Waiting &&
                 s.AgentId == null &&
                 agentDept != null &&
                 s.Department == agentDept));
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
                .Where(m => m.SessionId == s.Id
                            && !_db.MessageHiddenFors.Any(h => h.MessageId == m.Id && h.UserId == userId))
                .OrderByDescending(m => m.Id)
                .FirstOrDefault())
            .Where(m => m != null)
            .ToDictionaryAsync(m => m!.SessionId, m => m!);

        var queuePositions = await _queueService.ComputeQueuePositionsAsync(_db);

        var result = sessions.Select(s =>
        {
            latestMessages.TryGetValue(s.Id, out var lastMsg);
            queuePositions.TryGetValue(s.Id, out var pos);
            return MapToSessionDto(s, lastMsg, pos > 0 ? pos : null);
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

        // Neu khach chon phong ban ngay -> tim nhan vien Online it khach nhat (< 5); neu day tai thi xep Hang doi FIFO
        User? assignedAgent = null;
        if (department != null)
        {
            assignedAgent = await _assigner.SelectNextAgentAsync(_db, department);
            if (assignedAgent != null)
            {
                session.AgentId = assignedAgent.Id;
                session.Status = SessionStatuses.Active;
            }
            else
            {
                session.QueuedAt = DateTime.UtcNow;
                session.Status = SessionStatuses.Waiting;
            }
        }

        _db.ChatSessions.Add(session);
        await _db.SaveChangesAsync();

        int? queuePosition = null;
        if (department != null && assignedAgent == null)
        {
            var positions = await _queueService.ComputeQueuePositionsAsync(_db, department);
            if (positions.TryGetValue(session.Id, out var pos))
            {
                queuePosition = pos;
            }
        }

        Message? lastCreatedMsg = null;
        var botUser = await _db.Users.FirstOrDefaultAsync(u => u.Username == AutoReplyBotService.BotUsername);

        if (botUser != null && string.IsNullOrWhiteSpace(request?.InitialMessage))
        {
            var welcomeContent = assignedAgent != null && department != null
                ? _botService.GetAssignedConfirmationMessage(assignedAgent.FullName, department, projectName)
                : (department != null && queuePosition.HasValue
                    ? _botService.GetQueuedConfirmationMessage(department, queuePosition.Value, projectName)
                    : _botService.GetWelcomeMessage(fullName, department, projectName));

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
        else if (department != null && queuePosition.HasValue)
        {
            var projectSuffix = !string.IsNullOrWhiteSpace(projectName) ? $" · Dự án: {projectName}" : string.Empty;
            var sysMsg = new Message
            {
                SessionId = session.Id,
                SenderId = userId,
                Content = $"Đã đưa vào hàng đợi phòng {SupportDepartments.GetDisplayName(department)}{projectSuffix} — vị trí #{queuePosition.Value}.",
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
        var dto = MapToSessionDto(session, lastCreatedMsg, queuePosition);

        if (assignedAgent != null && department != null)
        {
            await NotifyAssignedAgentAsync(session, dto, assignedAgent, fullName, NotificationTypes.SessionAssigned, null);
        }
        else if (department != null)
        {
            var createdPacket = new ChatPacket
            {
                Type = PacketTypes.SessionCreated,
                SessionId = session.Id,
                SenderId = userId,
                SenderName = fullName,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(dto, JsonOptions)
            };
            await _queueService.SendToDepartmentAgentsAsync(_db, department, createdPacket);
            await _queueService.BroadcastQueuePositionsAsync(_db, department);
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
        var botUser = await _db.Users.FirstOrDefaultAsync(u => u.Username == AutoReplyBotService.BotUsername);
        var projectSuffix = !string.IsNullOrWhiteSpace(session.ProjectName) ? $" · Dự án: {session.ProjectName}" : string.Empty;

        // Neu tat ca nhan vien phong ban deu ban (5/5) hoac Offline -> dua vao Hang doi FIFO
        if (assignedAgent == null)
        {
            session.Department = targetDept;
            session.AgentId = null;
            session.Agent = null;
            session.Status = SessionStatuses.Waiting;
            session.QueuedAt = DateTime.UtcNow;
            session.BotActive = true;
            await _db.SaveChangesAsync();

            var positions = await _queueService.ComputeQueuePositionsAsync(_db, targetDept);
            var qPos = positions.TryGetValue(session.Id, out var p) ? p : 1;

            var qSysMsg = new Message
            {
                SessionId = session.Id,
                SenderId = userId,
                Content = $"Đã đưa vào hàng đợi phòng {SupportDepartments.GetDisplayName(targetDept)}{projectSuffix} — vị trí #{qPos}.",
                MsgType = MessageTypes.System,
                Status = MessageStatuses.Sent,
                CreatedAt = DateTime.UtcNow
            };
            _db.Messages.Add(qSysMsg);
            Message qLastMsg = qSysMsg;

            Message? qBotMsg = null;
            if (botUser != null)
            {
                qBotMsg = new Message
                {
                    SessionId = session.Id,
                    SenderId = botUser.Id,
                    Content = _botService.GetQueuedConfirmationMessage(targetDept, qPos, session.ProjectName),
                    MsgType = MessageTypes.Text,
                    Status = MessageStatuses.Delivered,
                    CreatedAt = DateTime.UtcNow.AddMilliseconds(40)
                };
                _db.Messages.Add(qBotMsg);
                qLastMsg = qBotMsg;
            }

            await _db.SaveChangesAsync();

            var qDto = MapToSessionDto(session, qLastMsg, qPos);
            var qSysDto = MapToMessageDto(qSysMsg, fullName, role);
            var qBotDto = qBotMsg != null && botUser != null
                ? ChatDtoMapper.ToMessageDto(qBotMsg, null, botUser.FullName, "BOT")
                : null;

            await _connectionManager.SendToUserAsync(session.CustomerId, new ChatPacket
            {
                Type = PacketTypes.SessionUpdated,
                SessionId = session.Id,
                SenderId = userId,
                SenderName = fullName,
                ServerMsgId = qLastMsg.Id,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(
                    new { session = qDto, systemMessage = qSysDto, botMessage = qBotDto }, JsonOptions)
            });

            await _queueService.SendToDepartmentAgentsAsync(_db, targetDept, new ChatPacket
            {
                Type = PacketTypes.SessionCreated,
                SessionId = session.Id,
                SenderId = userId,
                SenderName = fullName,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(qDto, JsonOptions)
            });

            await _queueService.BroadcastQueuePositionsAsync(_db, targetDept);
            return Ok(qDto);
        }

        session.Department = targetDept;
        session.AgentId = assignedAgent.Id;
        session.Agent = assignedAgent;
        session.Status = SessionStatuses.Active;
        session.QueuedAt = null;
        session.BotActive = true;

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

        var agentDept = await _db.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.Department)
            .FirstOrDefaultAsync();

        var targetCheck = await _db.ChatSessions
            .AsNoTracking()
            .Where(s => s.Id == id)
            .Select(s => new { s.Department, s.Status, s.AgentId })
            .FirstOrDefaultAsync();

        if (targetCheck == null)
        {
            return NotFound(new { message = "Không tìm thấy phiên hỗ trợ." });
        }

        if (targetCheck.Department != null && agentDept != null &&
            !string.Equals(targetCheck.Department, agentDept, StringComparison.OrdinalIgnoreCase))
        {
            return Forbid();
        }

        // Cap nhat atomic de tranh 2 nhan vien cung nhan 1 phien trong hang doi; tat Bot khi nhan vien chu dong tiep nhan
        var updatedRows = await _db.ChatSessions
            .Where(s => s.Id == id && s.Status == SessionStatuses.Waiting && s.AgentId == null)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(s => s.AgentId, userId)
                .SetProperty(s => s.Status, SessionStatuses.Active)
                .SetProperty(s => s.BotActive, false));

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
        if (!string.IsNullOrWhiteSpace(session.Department))
        {
            await _queueService.SendToDepartmentAgentsAsync(_db, session.Department, acceptedPacket);
            await _queueService.BroadcastQueuePositionsAsync(_db, session.Department);
        }
        else
        {
            await _connectionManager.BroadcastToRoleAsync(UserRoles.Agent, acceptedPacket);
        }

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

        // Neu phong ban dich day tai hoac khong ai Online -> kiem tra rieng truong hop phong ban chi co 1 nguoi
        if (nextAgent == null)
        {
            if (isSameDepartment)
            {
                var deptMemberCount = await _db.Users
                    .AsNoTracking()
                    .CountAsync(u => u.Role == UserRoles.Agent
                                     && u.Department == targetDept
                                     && u.Username != AutoReplyBotService.BotUsername
                                     && RoundRobinAssignerService.OfficialAgentUsernames.Contains(u.Username));
                if (deptMemberCount <= 1)
                {
                    return BadRequest(new
                    {
                        message = "Phòng ban này chỉ có 1 nhân viên nên không thể chuyển cho người khác cùng bộ phận."
                    });
                }
            }

            session.Department = targetDept;
            session.AgentId = null;
            session.Agent = null;
            session.Status = SessionStatuses.Waiting;
            session.QueuedAt = DateTime.UtcNow;
            session.BotActive = true;
            await _db.SaveChangesAsync();

            var positions = await _queueService.ComputeQueuePositionsAsync(_db, targetDept);
            var qPos = positions.TryGetValue(session.Id, out var p) ? p : 1;

            var qSysContent = isSameDepartment
                ? $"Nhân viên {fullName} đã đưa phiên hỗ trợ vào hàng đợi nội bộ bộ phận {SupportDepartments.GetDisplayName(targetDept)} (vị trí #{qPos})."
                : $"Nhân viên {fullName} đã chuyển phiên hỗ trợ sang hàng đợi bộ phận {SupportDepartments.GetDisplayName(targetDept)} (vị trí #{qPos}).";

            var qSysMsg = new Message
            {
                SessionId = session.Id,
                SenderId = userId,
                Content = qSysContent,
                MsgType = MessageTypes.System,
                Status = MessageStatuses.Sent,
                CreatedAt = DateTime.UtcNow
            };
            _db.Messages.Add(qSysMsg);
            await _db.SaveChangesAsync();

            var qDto = MapToSessionDto(session, qSysMsg, qPos);
            var qSysDto = MapToMessageDto(qSysMsg, fullName, role);

            var qTransferPacket = new ChatPacket
            {
                Type = PacketTypes.SessionTransferred,
                SessionId = session.Id,
                SenderId = userId,
                SenderName = fullName,
                ServerMsgId = qSysMsg.Id,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(new { session = qDto, systemMessage = qSysDto }, JsonOptions)
            };

            await _connectionManager.SendToUserAsync(session.CustomerId, qTransferPacket);
            if (previousAgentId.HasValue)
            {
                await _connectionManager.SendToUserAsync(previousAgentId.Value, qTransferPacket);
            }
            await _queueService.SendToDepartmentAgentsAsync(_db, targetDept, qTransferPacket);
            await _queueService.BroadcastQueuePositionsAsync(_db, targetDept);

            if (previousAgentId.HasValue)
            {
                await _queueService.TryDispatchQueuedSessionsForAgentAsync(_db, previousAgentId.Value);
            }

            return Ok(qDto);
        }

        session.Department = targetDept;
        session.AgentId = nextAgent.Id;
        session.Agent = nextAgent;
        session.Status = SessionStatuses.Active;
        session.QueuedAt = null;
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

        // Nhan vien cu vua giai phong 1 slot -> tu dong day khach dau hang doi neu co
        if (previousAgentId.HasValue && previousAgentId.Value != nextAgent.Id)
        {
            await _queueService.TryDispatchQueuedSessionsForAgentAsync(_db, previousAgentId.Value);
        }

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

        var wasWaiting = session.Status == SessionStatuses.Waiting;
        var waitingDept = session.Department;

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
            // Tu dong day khach dau hang doi FIFO cho nhan vien vua dong phien
            await _queueService.TryDispatchQueuedSessionsForAgentAsync(_db, session.AgentId.Value);
        }
        else if (wasWaiting && !string.IsNullOrWhiteSpace(waitingDept))
        {
            await _queueService.SendToDepartmentAgentsAsync(_db, waitingDept, closedPacket);
            await _queueService.BroadcastQueuePositionsAsync(_db, waitingDept);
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
        var wasWaiting = session.Status == SessionStatuses.Waiting;
        var waitingDept = session.Department;

        // Xoa sach cac ban ghi phu thuoc theo thu tu tranh loi khoa ngoai
        var notifications = await _db.Notifications.Where(n => n.SessionId == id).ToListAsync();
        if (notifications.Count > 0) _db.Notifications.RemoveRange(notifications);

        var msgIds = await _db.Messages.Where(m => m.SessionId == id).Select(m => m.Id).ToListAsync();
        if (msgIds.Count > 0)
        {
            var reactions = await _db.MessageReactions.Where(r => msgIds.Contains(r.MessageId)).ToListAsync();
            if (reactions.Count > 0) _db.MessageReactions.RemoveRange(reactions);

            var hiddenEntries = await _db.MessageHiddenFors.Where(h => msgIds.Contains(h.MessageId)).ToListAsync();
            if (hiddenEntries.Count > 0) _db.MessageHiddenFors.RemoveRange(hiddenEntries);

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

        // Dong bo real-time xoa phien sang ca 2 phia (va hang doi neu phien dang WAITING)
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
            await _queueService.TryDispatchQueuedSessionsForAgentAsync(_db, agentId.Value);
        }
        else if (wasWaiting && !string.IsNullOrWhiteSpace(waitingDept))
        {
            await _queueService.SendToDepartmentAgentsAsync(_db, waitingDept, deletedPacket);
            await _queueService.BroadcastQueuePositionsAsync(_db, waitingDept);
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
            .Where(m => m.SessionId == id
                        && m.Id > afterId
                        && !_db.MessageHiddenFors.Any(h => h.MessageId == m.Id && h.UserId == userId))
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

    private SessionDto MapToSessionDto(ChatSession s, Message? lastMsg, int? queuePosition = null) => new(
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
        s.BotActive,
        queuePosition,
        s.QueuedAt
    );

    private static MessageDto MapToMessageDto(Message m, string senderName, string senderRole) =>
        ChatDtoMapper.ToMessageDto(m, null, senderName, senderRole);
}
