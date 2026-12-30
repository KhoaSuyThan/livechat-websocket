using System.Text.Json;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Services;

/// <summary>
/// Quan ly Hang doi FIFO theo tung phong ban:
/// - Tinh vi tri xep hang (#1, #2...) cho cac phien WAITING
/// - Tu dong day phien dau hang doi cho nhan vien khi ho dong phien, chuyen bo phan hoac vua Online tro lai
/// - Dong bo real-time vi tri hang doi qua WebSocket (QUEUE_UPDATED)
/// </summary>
public class SessionQueueService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly ConnectionManager _connectionManager;
    private readonly RoundRobinAssignerService _assigner;
    private readonly AutoReplyBotService _botService;

    public SessionQueueService(
        ConnectionManager connectionManager,
        RoundRobinAssignerService assigner,
        AutoReplyBotService botService)
    {
        _connectionManager = connectionManager;
        _assigner = assigner;
        _botService = botService;
    }

    /// <summary>
    /// Tinh vi tri FIFO (1-based) cua cac phien dang WAITING theo tung phong ban
    /// </summary>
    public async Task<Dictionary<long, int>> ComputeQueuePositionsAsync(AppDbContext db, string? department = null)
    {
        var query = db.ChatSessions
            .AsNoTracking()
            .Where(s => s.Status == SessionStatuses.Waiting && s.AgentId == null && s.Department != null);

        if (!string.IsNullOrWhiteSpace(department))
        {
            var dept = SupportDepartments.Normalize(department);
            query = query.Where(s => s.Department == dept);
        }

        var waitingSessions = await query
            .Select(s => new { s.Id, s.Department, SortTime = s.QueuedAt ?? s.CreatedAt })
            .OrderBy(s => s.SortTime)
            .ThenBy(s => s.Id)
            .ToListAsync();

        var result = new Dictionary<long, int>();
        foreach (var group in waitingSessions.GroupBy(s => s.Department!))
        {
            var pos = 1;
            foreach (var item in group)
            {
                result[item.Id] = pos++;
            }
        }

        return result;
    }

    /// <summary>
    /// Gui goi tin WebSocket toi tat ca nhan vien dang Online thuoc mot phong ban cu the
    /// </summary>
    public async Task SendToDepartmentAgentsAsync(
        AppDbContext db,
        string department,
        ChatPacket packet,
        long? excludeAgentId = null)
    {
        var dept = SupportDepartments.Normalize(department);
        var agentIds = await db.Users
            .AsNoTracking()
            .Where(u => u.Role == UserRoles.Agent
                        && u.Department == dept
                        && u.Username != AutoReplyBotService.BotUsername)
            .Select(u => u.Id)
            .ToListAsync();

        foreach (var id in agentIds)
        {
            if (excludeAgentId.HasValue && id == excludeAgentId.Value) continue;
            await _connectionManager.SendToUserAsync(id, packet);
        }
    }

    /// <summary>
    /// Cap nhat lai vi tri hang doi (#1, #2...) cho khach dang cho va nhan vien cung phong ban
    /// </summary>
    public async Task BroadcastQueuePositionsAsync(AppDbContext db, string department)
    {
        var dept = SupportDepartments.Normalize(department);
        var waitingSessions = await db.ChatSessions
            .AsNoTracking()
            .Where(s => s.Status == SessionStatuses.Waiting && s.AgentId == null && s.Department == dept)
            .Select(s => new { s.Id, s.CustomerId, SortTime = s.QueuedAt ?? s.CreatedAt })
            .OrderBy(s => s.SortTime)
            .ThenBy(s => s.Id)
            .ToListAsync();

        var positions = waitingSessions
            .Select((s, idx) => new { sessionId = s.Id, queuePosition = idx + 1 })
            .ToList();

        var packet = new ChatPacket
        {
            Type = PacketTypes.QueueUpdated,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new { department = dept, positions }, JsonOptions)
        };

        var sentCustomers = new HashSet<long>();
        foreach (var s in waitingSessions)
        {
            if (sentCustomers.Add(s.CustomerId))
            {
                await _connectionManager.SendToUserAsync(s.CustomerId, packet);
            }
        }

        await SendToDepartmentAgentsAsync(db, dept, packet);
    }

    /// <summary>
    /// Tu dong day phien WAITING lau nhat (FIFO) trong phong ban cho nhan vien neu con trong slot (&lt; 5)
    /// </summary>
    public async Task<int> TryDispatchQueuedSessionsForAgentAsync(AppDbContext db, long agentId)
    {
        if (!_connectionManager.IsUserOnline(agentId))
        {
            return 0;
        }

        var agent = await db.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == agentId
                                      && u.Role == UserRoles.Agent
                                      && u.Department != null
                                      && u.Username != AutoReplyBotService.BotUsername);
        if (agent?.Department == null)
        {
            return 0;
        }

        var dept = agent.Department;
        var activeCount = await db.ChatSessions
            .AsNoTracking()
            .CountAsync(s => s.Status == SessionStatuses.Active && s.AgentId == agent.Id);

        var dispatchedCount = 0;
        var botUser = await db.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Username == AutoReplyBotService.BotUsername);

        while (activeCount < _assigner.MaxConcurrentSessionsPerAgent)
        {
            var candidateId = await db.ChatSessions
                .AsNoTracking()
                .Where(s => s.Status == SessionStatuses.Waiting && s.AgentId == null && s.Department == dept)
                .OrderBy(s => s.QueuedAt ?? s.CreatedAt)
                .ThenBy(s => s.Id)
                .Select(s => (long?)s.Id)
                .FirstOrDefaultAsync();

            if (!candidateId.HasValue)
            {
                break;
            }

            // Cap nhat atomic chong tranh chap khi 2 nhan vien ranh cung luc
            var updatedRows = await db.ChatSessions
                .Where(s => s.Id == candidateId.Value && s.Status == SessionStatuses.Waiting && s.AgentId == null)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(s => s.AgentId, agent.Id)
                    .SetProperty(s => s.Status, SessionStatuses.Active)
                    .SetProperty(s => s.BotActive, true));

            if (updatedRows == 0)
            {
                continue;
            }

            activeCount++;
            dispatchedCount++;

            var session = await db.ChatSessions
                .Include(s => s.Customer)
                .Include(s => s.Agent)
                .FirstOrDefaultAsync(s => s.Id == candidateId.Value);

            if (session == null) continue;

            var customerName = session.Customer?.FullName ?? "Khách hàng";
            var projectSuffix = !string.IsNullOrWhiteSpace(session.ProjectName)
                ? $" · Dự án: {session.ProjectName}"
                : string.Empty;

            var sysMsg = new Message
            {
                SessionId = session.Id,
                SenderId = session.CustomerId,
                Content = $"Hệ thống đã tự động phân công {agent.FullName} ({SupportDepartments.GetDisplayName(dept)}){projectSuffix} từ hàng đợi.",
                MsgType = MessageTypes.System,
                Status = MessageStatuses.Sent,
                CreatedAt = DateTime.UtcNow
            };
            db.Messages.Add(sysMsg);
            Message lastMsg = sysMsg;

            Message? botMsg = null;
            if (botUser != null)
            {
                botMsg = new Message
                {
                    SessionId = session.Id,
                    SenderId = botUser.Id,
                    Content = _botService.GetAssignedConfirmationMessage(agent.FullName, dept, session.ProjectName),
                    MsgType = MessageTypes.Text,
                    Status = MessageStatuses.Delivered,
                    CreatedAt = DateTime.UtcNow.AddMilliseconds(30)
                };
                db.Messages.Add(botMsg);
                lastMsg = botMsg;
            }

            var notif = new Notification
            {
                UserId = agent.Id,
                SessionId = session.Id,
                Type = NotificationTypes.SessionAssigned,
                Title = $"Phiên từ hàng đợi #{session.Id} ({dept})",
                Body = $"Khách hàng {customerName}{projectSuffix} đã được tự động phân công cho bạn.",
                IsRead = false,
                CreatedAt = DateTime.UtcNow
            };
            db.Notifications.Add(notif);
            await db.SaveChangesAsync();

            var dto = new SessionDto(
                session.Id,
                session.CustomerId,
                customerName,
                _connectionManager.IsUserOnline(session.CustomerId),
                agent.Id,
                agent.FullName,
                _connectionManager.IsUserOnline(agent.Id),
                session.Status,
                session.CreatedAt,
                session.ClosedAt,
                ChatDtoMapper.FormatLastMessagePreview(lastMsg),
                lastMsg.CreatedAt,
                session.Rating,
                session.RatingComment,
                ChatDtoMapper.BuildAvatarUrl(session.CustomerId, session.Customer?.AvatarUpdatedAt),
                ChatDtoMapper.BuildAvatarUrl(agent.Id, agent.AvatarUpdatedAt),
                session.Department,
                session.ProjectName,
                session.BotActive,
                null,
                session.QueuedAt
            );

            var sysMsgDto = ChatDtoMapper.ToMessageDto(
                sysMsg, null, customerName, session.Customer?.Role ?? UserRoles.Customer,
                ChatDtoMapper.BuildAvatarUrl(session.CustomerId, session.Customer?.AvatarUpdatedAt));
            var botMsgDto = botMsg != null && botUser != null
                ? ChatDtoMapper.ToMessageDto(botMsg, null, botUser.FullName, "BOT")
                : null;

            var assignedPacket = new ChatPacket
            {
                Type = PacketTypes.SessionAssigned,
                SessionId = session.Id,
                SenderId = session.CustomerId,
                SenderName = customerName,
                ServerMsgId = lastMsg.Id,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(
                    new { session = dto, systemMessage = sysMsgDto, botMessage = botMsgDto }, JsonOptions)
            };

            await _connectionManager.SendToUserAsync(session.CustomerId, assignedPacket);
            await _connectionManager.SendToUserAsync(agent.Id, assignedPacket);

            // Thong bao cho cac dong nghiep cung phong ban go phien khoi hang doi
            var removeQueuePacket = new ChatPacket
            {
                Type = PacketTypes.SessionAccepted,
                SessionId = session.Id,
                SenderId = agent.Id,
                SenderName = agent.FullName,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(new { session = dto }, JsonOptions)
            };
            await SendToDepartmentAgentsAsync(db, dept, removeQueuePacket, excludeAgentId: agent.Id);

            var notifPacket = new ChatPacket
            {
                Type = PacketTypes.NotificationNew,
                SessionId = session.Id,
                SenderId = session.CustomerId,
                SenderName = customerName,
                Timestamp = notif.CreatedAt,
                Payload = JsonSerializer.SerializeToElement(new NotificationDto(
                    notif.Id, notif.SessionId, notif.Type, notif.Title, notif.Body, notif.IsRead, notif.CreatedAt), JsonOptions)
            };
            await _connectionManager.SendToUserAsync(agent.Id, notifPacket);
        }

        if (dispatchedCount > 0)
        {
            await BroadcastQueuePositionsAsync(db, dept);
        }

        return dispatchedCount;
    }
}
