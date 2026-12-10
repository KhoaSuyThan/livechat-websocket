using System.Net.WebSockets;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Services;

/// <summary>
/// Xu ly vong lap nhan/gui WebSocket thuan:
/// - Dinh tuyen tin nhan 2 chieu, ACK, chong trung lap clientMsgId
/// - Auto-Reply Bot khi phien dang o trang thai WAITING
/// - Typing indicator, trang thai DELIVERED/READ, Heartbeat va Reconnect Sync
/// </summary>
public class ChatWebSocketHandler
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ConnectionManager _connectionManager;
    private readonly JwtService _jwtService;
    private readonly AutoReplyBotService _botService;
    private readonly ILogger<ChatWebSocketHandler> _logger;

    public ChatWebSocketHandler(
        IServiceScopeFactory scopeFactory,
        ConnectionManager connectionManager,
        JwtService jwtService,
        AutoReplyBotService botService,
        ILogger<ChatWebSocketHandler> logger)
    {
        _scopeFactory = scopeFactory;
        _connectionManager = connectionManager;
        _jwtService = jwtService;
        _botService = botService;
        _logger = logger;
    }

    public async Task HandleAsync(HttpContext context)
    {
        if (!context.WebSockets.IsWebSocketRequest)
        {
            context.Response.StatusCode = StatusCodes.Status400BadRequest;
            return;
        }

        var token = context.Request.Query["token"].ToString();
        var principal = _jwtService.ValidateToken(token);
        if (principal == null)
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        var userIdStr = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        var role = principal.FindFirstValue(ClaimTypes.Role) ?? UserRoles.Customer;
        var fullName = principal.FindFirstValue("fullName") ?? "User";

        if (!long.TryParse(userIdStr, out var userId))
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        var remoteIp = context.Request.Headers["X-Forwarded-For"].FirstOrDefault()?.Split(',')[0].Trim()
                       ?? context.Connection.RemoteIpAddress?.ToString()
                       ?? "unknown";

        using var webSocket = await context.WebSockets.AcceptWebSocketAsync();
        var conn = _connectionManager.AddConnection(userId, role, fullName, remoteIp, webSocket);
        _logger.LogInformation("WebSocket connected: userId={UserId}, role={Role}, ip={Ip}, connId={ConnId}",
            userId, role, remoteIp, conn.ConnectionId);

        await UpdateUserPresenceAsync(userId, true);

        try
        {
            await ReceiveLoopAsync(conn, context.RequestAborted);
        }
        catch (OperationCanceledException)
        {
            // Ung dung dang shutdown
        }
        catch (WebSocketException ex)
        {
            _logger.LogWarning("WebSocket interrupted for userId={UserId}: {Msg}", userId, ex.Message);
        }
        finally
        {
            var isLastConnection = _connectionManager.RemoveConnection(userId, conn.ConnectionId);
            if (isLastConnection)
            {
                await UpdateUserPresenceAsync(userId, false);
            }

            if (webSocket.State == WebSocketState.Open || webSocket.State == WebSocketState.CloseReceived)
            {
                try
                {
                    await webSocket.CloseAsync(WebSocketCloseStatus.NormalClosure, "Closed", CancellationToken.None);
                }
                catch
                {
                    // Bo qua neu socket da bi huy
                }
            }
            _logger.LogInformation("WebSocket disconnected: userId={UserId}, connId={ConnId}", userId, conn.ConnectionId);
        }
    }

    /// <summary>
    /// Vong lap doc tung frame WebSocket (ghep frame neu du lieu dai hon buffer 4KB)
    /// </summary>
    private async Task ReceiveLoopAsync(WebSocketConnection conn, CancellationToken ct)
    {
        var buffer = new byte[4096];

        while (conn.Socket.State == WebSocketState.Open && !ct.IsCancellationRequested)
        {
            using var ms = new MemoryStream();
            WebSocketReceiveResult result;

            do
            {
                result = await conn.Socket.ReceiveAsync(new ArraySegment<byte>(buffer), ct);
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    return;
                }
                ms.Write(buffer, 0, result.Count);
            }
            while (!result.EndOfMessage);

            if (result.MessageType != WebSocketMessageType.Text)
            {
                continue;
            }

            var json = Encoding.UTF8.GetString(ms.ToArray());
            if (string.IsNullOrWhiteSpace(json))
            {
                continue;
            }

            ChatPacket? packet;
            try
            {
                packet = JsonSerializer.Deserialize<ChatPacket>(json, JsonOptions);
            }
            catch
            {
                await SendErrorAsync(conn, "Invalid packet JSON format");
                continue;
            }

            if (packet == null || string.IsNullOrWhiteSpace(packet.Type))
            {
                continue;
            }

            _connectionManager.IncrementReceived();
            _connectionManager.TouchHeartbeat(conn);
            await DispatchPacketAsync(conn, packet);
        }
    }

    private async Task DispatchPacketAsync(WebSocketConnection conn, ChatPacket packet)
    {
        switch (packet.Type)
        {
            case PacketTypes.Ping:
                await _connectionManager.SendPacketAsync(conn, new ChatPacket
                {
                    Type = PacketTypes.Pong,
                    Timestamp = DateTime.UtcNow
                });
                break;

            case PacketTypes.ChatMsg:
                await HandleChatMessageAsync(conn, packet);
                break;

            case PacketTypes.Typing:
                await HandleTypingAsync(conn, packet);
                break;

            case PacketTypes.MsgRead:
                await HandleMsgReadAsync(conn, packet);
                break;

            case PacketTypes.SyncRequest:
                await HandleSyncRequestAsync(conn, packet);
                break;

            default:
                await SendErrorAsync(conn, $"Unsupported packet type: {packet.Type}");
                break;
        }
    }

    private async Task HandleChatMessageAsync(WebSocketConnection conn, ChatPacket packet)
    {
        if (!packet.SessionId.HasValue || packet.Payload == null)
        {
            await SendErrorAsync(conn, "Missing sessionId or payload for CHAT_MSG");
            return;
        }

        string? content = null;
        if (packet.Payload.Value.TryGetProperty("content", out var contentProp))
        {
            content = contentProp.GetString();
        }

        if (string.IsNullOrWhiteSpace(content))
        {
            await SendErrorAsync(conn, "Message content cannot be empty");
            return;
        }

        content = content.Trim();

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var session = await db.ChatSessions
            .FirstOrDefaultAsync(s => s.Id == packet.SessionId.Value);

        if (session == null)
        {
            await SendErrorAsync(conn, "Chat session not found");
            return;
        }

        if (session.Status == SessionStatuses.Closed)
        {
            await SendErrorAsync(conn, "Chat session is already closed");
            return;
        }

        var isParticipant = session.CustomerId == conn.UserId || session.AgentId == conn.UserId;
        if (!isParticipant)
        {
            await SendErrorAsync(conn, "You are not a participant of this session");
            return;
        }

        var recipientId = session.CustomerId == conn.UserId ? session.AgentId : session.CustomerId;
        var recipientOnline = recipientId.HasValue && _connectionManager.IsUserOnline(recipientId.Value);

        Message? message = null;

        // Chong trung lap tin nhan (Idempotency) neu client gui lai tu Outbox luc mang chap chon
        if (!string.IsNullOrWhiteSpace(packet.ClientMsgId))
        {
            message = await db.Messages.FirstOrDefaultAsync(m =>
                m.SessionId == session.Id &&
                m.SenderId == conn.UserId &&
                m.ClientMsgId == packet.ClientMsgId);
        }

        var isNewMessage = false;
        if (message == null)
        {
            message = new Message
            {
                SessionId = session.Id,
                SenderId = conn.UserId,
                ClientMsgId = packet.ClientMsgId,
                Content = content,
                MsgType = MessageTypes.Text,
                Status = recipientOnline ? MessageStatuses.Delivered : MessageStatuses.Sent,
                CreatedAt = DateTime.UtcNow
            };
            db.Messages.Add(message);
            await db.SaveChangesAsync();
            isNewMessage = true;
        }

        // Gui ACK xac nhan Server da luu DB kem trang thai SENT hoac DELIVERED
        var ackPacket = new ChatPacket
        {
            Type = PacketTypes.MsgAck,
            SessionId = session.Id,
            SenderId = conn.UserId,
            ClientMsgId = message.ClientMsgId,
            ServerMsgId = message.Id,
            Timestamp = message.CreatedAt,
            Payload = JsonSerializer.SerializeToElement(new { status = message.Status }, JsonOptions)
        };
        await _connectionManager.SendToUserAsync(conn.UserId, ackPacket);

        if (!isNewMessage)
        {
            return;
        }

        var msgDto = new MessageDto(
            message.Id,
            message.SessionId,
            message.SenderId,
            conn.FullName,
            conn.Role,
            message.ClientMsgId,
            message.Content,
            message.MsgType,
            message.Status,
            message.CreatedAt
        );

        var outbound = new ChatPacket
        {
            Type = PacketTypes.ChatMsg,
            SessionId = session.Id,
            SenderId = conn.UserId,
            SenderName = conn.FullName,
            ClientMsgId = message.ClientMsgId,
            ServerMsgId = message.Id,
            Timestamp = message.CreatedAt,
            Payload = JsonSerializer.SerializeToElement(msgDto, JsonOptions)
        };

        await _connectionManager.SendToUserAsync(session.CustomerId, outbound);
        if (session.AgentId.HasValue && session.AgentId.Value != session.CustomerId)
        {
            await _connectionManager.SendToUserAsync(session.AgentId.Value, outbound);
        }

        // Neu phien dang WAITING (chua co nhan vien nhan) va Khach hang gui tin -> Auto-Reply Bot tra loi ngay
        if (session.Status == SessionStatuses.Waiting && conn.Role == UserRoles.Customer)
        {
            var botUser = await db.Users.FirstOrDefaultAsync(u => u.Username == AutoReplyBotService.BotUsername);
            if (botUser != null)
            {
                var replyText = _botService.GenerateReply(content);
                var botMsg = new Message
                {
                    SessionId = session.Id,
                    SenderId = botUser.Id,
                    Content = replyText,
                    MsgType = MessageTypes.Text,
                    Status = MessageStatuses.Delivered,
                    CreatedAt = DateTime.UtcNow
                };
                db.Messages.Add(botMsg);
                await db.SaveChangesAsync();

                var botDto = new MessageDto(
                    botMsg.Id,
                    botMsg.SessionId,
                    botMsg.SenderId,
                    botUser.FullName,
                    "BOT",
                    null,
                    botMsg.Content,
                    botMsg.MsgType,
                    botMsg.Status,
                    botMsg.CreatedAt
                );

                var botOutbound = new ChatPacket
                {
                    Type = PacketTypes.ChatMsg,
                    SessionId = session.Id,
                    SenderId = botUser.Id,
                    SenderName = botUser.FullName,
                    ServerMsgId = botMsg.Id,
                    Timestamp = botMsg.CreatedAt,
                    Payload = JsonSerializer.SerializeToElement(botDto, JsonOptions)
                };

                await _connectionManager.SendToUserAsync(session.CustomerId, botOutbound);
            }
        }
    }

    /// <summary>
    /// Chuyen tiep goi tin TYPING thoi gian thuc (khong luu DB) toi doi phuong trong phien
    /// </summary>
    private async Task HandleTypingAsync(WebSocketConnection conn, ChatPacket packet)
    {
        if (!packet.SessionId.HasValue || packet.Payload == null)
        {
            return;
        }

        var isTyping = false;
        if (packet.Payload.Value.TryGetProperty("isTyping", out var typingProp) &&
            (typingProp.ValueKind == JsonValueKind.True || typingProp.ValueKind == JsonValueKind.False))
        {
            isTyping = typingProp.GetBoolean();
        }

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var session = await db.ChatSessions
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == packet.SessionId.Value);

        if (session == null || session.Status != SessionStatuses.Active)
        {
            return;
        }

        long? recipientId = null;
        if (session.CustomerId == conn.UserId) recipientId = session.AgentId;
        else if (session.AgentId == conn.UserId) recipientId = session.CustomerId;

        if (!recipientId.HasValue)
        {
            return;
        }

        await _connectionManager.SendToUserAsync(recipientId.Value, new ChatPacket
        {
            Type = PacketTypes.Typing,
            SessionId = session.Id,
            SenderId = conn.UserId,
            SenderName = conn.FullName,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new
            {
                isTyping,
                senderName = conn.FullName
            }, JsonOptions)
        });
    }

    /// <summary>
    /// Danh dau cac tin nhan cua doi phuong trong phien la READ va bao lai trang thai cho nguoi gui
    /// </summary>
    private async Task HandleMsgReadAsync(WebSocketConnection conn, ChatPacket packet)
    {
        if (!packet.SessionId.HasValue || packet.Payload == null)
        {
            return;
        }

        long lastReadMsgId = 0;
        if (packet.Payload.Value.TryGetProperty("lastReadMsgId", out var idProp) && idProp.TryGetInt64(out var parsed))
        {
            lastReadMsgId = parsed;
        }

        if (lastReadMsgId <= 0)
        {
            return;
        }

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var session = await db.ChatSessions
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == packet.SessionId.Value);

        if (session == null)
        {
            return;
        }

        if (session.CustomerId != conn.UserId && session.AgentId != conn.UserId)
        {
            return;
        }

        var updated = await db.Messages
            .Where(m => m.SessionId == session.Id &&
                        m.SenderId != conn.UserId &&
                        m.Id <= lastReadMsgId &&
                        m.Status != MessageStatuses.Read)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.Status, MessageStatuses.Read));

        if (updated == 0)
        {
            return;
        }

        var recipientId = session.CustomerId == conn.UserId ? session.AgentId : session.CustomerId;
        if (recipientId.HasValue)
        {
            await _connectionManager.SendToUserAsync(recipientId.Value, new ChatPacket
            {
                Type = PacketTypes.MsgStatusUpdate,
                SessionId = session.Id,
                SenderId = conn.UserId,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(new
                {
                    sessionId = session.Id,
                    upToMsgId = lastReadMsgId,
                    status = MessageStatuses.Read
                }, JsonOptions)
            });
        }
    }

    /// <summary>
    /// Dong bo tin nhan bi lo (id > lastServerMsgId) va trang thai cac phien khi Client ket noi lai
    /// </summary>
    private async Task HandleSyncRequestAsync(WebSocketConnection conn, ChatPacket packet)
    {
        long lastServerMsgId = 0;
        if (packet.Payload.HasValue && packet.Payload.Value.TryGetProperty("lastServerMsgId", out var idProp))
        {
            if (idProp.ValueKind == JsonValueKind.Number && idProp.TryGetInt64(out var parsed))
            {
                lastServerMsgId = parsed;
            }
        }

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var userSessionsQuery = db.ChatSessions
            .Include(s => s.Customer)
            .Include(s => s.Agent)
            .AsQueryable();

        if (conn.Role == UserRoles.Agent)
        {
            userSessionsQuery = userSessionsQuery.Where(s =>
                s.Status == SessionStatuses.Waiting ||
                s.AgentId == conn.UserId);
        }
        else
        {
            userSessionsQuery = userSessionsQuery.Where(s => s.CustomerId == conn.UserId);
        }

        var sessions = await userSessionsQuery
            .OrderByDescending(s => s.CreatedAt)
            .ToListAsync();

        var activeSessionIds = sessions.Select(s => s.Id).ToList();

        // Cap nhat cac tin nhan gui cho user nay khi user offline tu SENT -> DELIVERED ngay khi sync
        var deliveredCount = await db.Messages
            .Where(m => activeSessionIds.Contains(m.SessionId) &&
                        m.SenderId != conn.UserId &&
                        m.Status == MessageStatuses.Sent)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.Status, MessageStatuses.Delivered));

        if (deliveredCount > 0)
        {
            foreach (var s in sessions.Where(x => x.Status == SessionStatuses.Active))
            {
                var otherId = s.CustomerId == conn.UserId ? s.AgentId : s.CustomerId;
                if (otherId.HasValue)
                {
                    var maxId = await db.Messages
                        .Where(m => m.SessionId == s.Id && m.SenderId == otherId.Value)
                        .MaxAsync(m => (long?)m.Id) ?? 0;

                    if (maxId > 0)
                    {
                        await _connectionManager.SendToUserAsync(otherId.Value, new ChatPacket
                        {
                            Type = PacketTypes.MsgStatusUpdate,
                            SessionId = s.Id,
                            SenderId = conn.UserId,
                            Timestamp = DateTime.UtcNow,
                            Payload = JsonSerializer.SerializeToElement(new
                            {
                                sessionId = s.Id,
                                upToMsgId = maxId,
                                status = MessageStatuses.Delivered
                            }, JsonOptions)
                        });
                    }
                }
            }
        }

        var missedMessages = await db.Messages
            .Include(m => m.Sender)
            .Where(m => activeSessionIds.Contains(m.SessionId) && m.Id > lastServerMsgId)
            .OrderBy(m => m.Id)
            .Select(m => new MessageDto(
                m.Id,
                m.SessionId,
                m.SenderId,
                m.Sender != null ? m.Sender.FullName : "System",
                m.Sender != null && m.Sender.Username == AutoReplyBotService.BotUsername
                    ? "BOT"
                    : (m.Sender != null ? m.Sender.Role : UserRoles.Customer),
                m.ClientMsgId,
                m.Content,
                m.MsgType,
                m.Status,
                m.CreatedAt
            ))
            .ToListAsync();

        var sessionDtos = new List<SessionDto>();
        foreach (var s in sessions)
        {
            var lastMsg = await db.Messages
                .Where(m => m.SessionId == s.Id)
                .OrderByDescending(m => m.Id)
                .FirstOrDefaultAsync();

            sessionDtos.Add(new SessionDto(
                s.Id,
                s.CustomerId,
                s.Customer?.FullName ?? "Khách hàng",
                s.Customer != null && _connectionManager.IsUserOnline(s.CustomerId),
                s.AgentId,
                s.Agent?.FullName,
                s.AgentId.HasValue && _connectionManager.IsUserOnline(s.AgentId.Value),
                s.Status,
                s.CreatedAt,
                s.ClosedAt,
                lastMsg?.Content,
                lastMsg?.CreatedAt
            ));
        }

        var syncPayload = new
        {
            sessions = sessionDtos,
            missedMessages
        };

        await _connectionManager.SendPacketAsync(conn, new ChatPacket
        {
            Type = PacketTypes.SyncResponse,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(syncPayload, JsonOptions)
        });
    }

    private async Task UpdateUserPresenceAsync(long userId, bool isOnline)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId);
        if (user == null)
        {
            return;
        }

        user.IsOnline = isOnline;
        await db.SaveChangesAsync();

        var relatedSessions = await db.ChatSessions
            .Where(s => s.Status != SessionStatuses.Closed && (s.CustomerId == userId || s.AgentId == userId))
            .ToListAsync();

        foreach (var session in relatedSessions)
        {
            var presencePacket = new ChatPacket
            {
                Type = PacketTypes.PresenceUpdate,
                SessionId = session.Id,
                SenderId = userId,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(new
                {
                    userId,
                    role = user.Role,
                    isOnline
                }, JsonOptions)
            };

            if (session.CustomerId != userId)
            {
                await _connectionManager.SendToUserAsync(session.CustomerId, presencePacket);
            }
            if (session.AgentId.HasValue && session.AgentId.Value != userId)
            {
                await _connectionManager.SendToUserAsync(session.AgentId.Value, presencePacket);
            }
        }

        if (user.Role == UserRoles.Customer)
        {
            await _connectionManager.BroadcastToRoleAsync(UserRoles.Agent, new ChatPacket
            {
                Type = PacketTypes.PresenceUpdate,
                SenderId = userId,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(new
                {
                    userId,
                    role = user.Role,
                    isOnline
                }, JsonOptions)
            });
        }
    }

    private async Task SendErrorAsync(WebSocketConnection conn, string message)
    {
        await _connectionManager.SendPacketAsync(conn, new ChatPacket
        {
            Type = PacketTypes.Error,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new { message }, JsonOptions)
        });
    }
}
