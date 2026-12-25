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
    private static readonly HashSet<string> AllowedReactions = new(StringComparer.Ordinal)
    {
        "👍", "❤️", "😂", "😮", "😢", "😡"
    };

    private const int MaxWebSocketMessageBytes = 64 * 1024; // 64 KB / goi JSON WebSocket (anh/tep di qua REST API <= 5 MB)
    private const int MaxChatContentLength = 2000;
    private const int MaxAiRepliesPerSession = 10; // Gioi han toi da 10 luot goi Groq AI / phien de tranh ton quota API

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ConnectionManager _connectionManager;
    private readonly JwtService _jwtService;
    private readonly AutoReplyBotService _botService;
    private readonly SessionQueueService _queueService;
    private readonly ILogger<ChatWebSocketHandler> _logger;

    public ChatWebSocketHandler(
        IServiceScopeFactory scopeFactory,
        ConnectionManager connectionManager,
        JwtService jwtService,
        AutoReplyBotService botService,
        SessionQueueService queueService,
        ILogger<ChatWebSocketHandler> logger)
    {
        _scopeFactory = scopeFactory;
        _connectionManager = connectionManager;
        _jwtService = jwtService;
        _botService = botService;
        _queueService = queueService;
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
        var sessionId = principal.FindFirstValue("sid") ?? string.Empty;

        if (!long.TryParse(userIdStr, out var userId))
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        // Chan ket noi WebSocket thu 2 neu tai khoan dang online o mot phien dang nhap (sid) khac
        if (_connectionManager.HasOtherSessionOnline(userId, sessionId))
        {
            context.Response.StatusCode = StatusCodes.Status409Conflict;
            return;
        }

        var remoteIp = context.Request.Headers["X-Forwarded-For"].FirstOrDefault()?.Split(',')[0].Trim()
                       ?? context.Connection.RemoteIpAddress?.ToString()
                       ?? "unknown";

        using var webSocket = await context.WebSockets.AcceptWebSocketAsync();
        var conn = _connectionManager.AddConnection(userId, role, fullName, remoteIp, webSocket, sessionId);
        // Neu chinh chu F5 hoac mo tab khac cung sid -> dong socket cu de luon giu duy nhat 1 ket noi
        await _connectionManager.ReplaceSameSessionConnectionsAsync(userId, sessionId, conn.ConnectionId);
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
                if (ms.Length + result.Count > MaxWebSocketMessageBytes)
                {
                    await SendErrorAsync(conn, "Gói tin vượt quá kích thước cho phép (tối đa 64 KB).");
                    if (conn.Socket.State == WebSocketState.Open)
                    {
                        await conn.Socket.CloseAsync(WebSocketCloseStatus.MessageTooBig, "Message too big", ct);
                    }
                    return;
                }
                ms.Write(buffer, 0, result.Count);
            }
            while (!result.EndOfMessage);

            if (result.MessageType != WebSocketMessageType.Text)
            {
                continue;
            }

            var rawBytes = ms.ToArray();
            var json = Encoding.UTF8.GetString(rawBytes);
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

            _connectionManager.RecordReceived(conn, rawBytes.Length);
            _connectionManager.TouchHeartbeat(conn);
            await DispatchPacketAsync(conn, packet);
        }
    }

    private async Task DispatchPacketAsync(WebSocketConnection conn, ChatPacket packet)
    {
        switch (packet.Type)
        {
            case PacketTypes.Ping:
            {
                long? sentAtMs = null;
                if (packet.Payload.HasValue)
                {
                    sentAtMs = TryGetInt64Prop(packet.Payload.Value, "sentAtMs");
                    var reportedRtt = TryGetInt64Prop(packet.Payload.Value, "lastRttMs");
                    if (reportedRtt.HasValue)
                    {
                        _connectionManager.UpdateRtt(conn, (int)Math.Clamp(reportedRtt.Value, 0, 60000));
                    }
                }

                await _connectionManager.SendPacketAsync(conn, new ChatPacket
                {
                    Type = PacketTypes.Pong,
                    Timestamp = DateTime.UtcNow,
                    Payload = sentAtMs.HasValue
                        ? JsonSerializer.SerializeToElement(new { sentAtMs = sentAtMs.Value }, JsonOptions)
                        : null
                });
                break;
            }

            case PacketTypes.ChatMsg:
                await HandleChatMessageAsync(conn, packet);
                break;

            case PacketTypes.Typing:
                await HandleTypingAsync(conn, packet);
                break;

            case PacketTypes.MsgRead:
                await HandleMsgReadAsync(conn, packet);
                break;

            case PacketTypes.MsgRecall:
                await HandleMsgRecallAsync(conn, packet);
                break;

            case PacketTypes.MsgEdit:
                await HandleMsgEditAsync(conn, packet);
                break;

            case PacketTypes.MsgReaction:
                await HandleMsgReactionAsync(conn, packet);
                break;

            case PacketTypes.MsgPin:
                await HandleMsgPinAsync(conn, packet);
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
        // Kiem soat luong chong spam/flood goi tin CHAT_MSG (toi da 10 goi / 5 giay moi ket noi)
        if (!_connectionManager.TryConsumeChatRateLimit(conn, maxMessages: 10, windowSeconds: 5))
        {
            await _connectionManager.SendPacketAsync(conn, new ChatPacket
            {
                Type = PacketTypes.Error,
                SessionId = packet.SessionId,
                ClientMsgId = packet.ClientMsgId,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(new
                {
                    code = "RATE_LIMITED",
                    message = "Bạn đang gửi tin nhắn quá nhanh (tối đa 10 tin / 5 giây). Vui lòng thử lại sau vài giây.",
                    retryAfterSeconds = 5
                }, JsonOptions)
            });
            return;
        }

        if (!packet.SessionId.HasValue || packet.Payload == null)
        {
            await SendErrorAsync(conn, "Missing sessionId or payload for CHAT_MSG");
            return;
        }

        string? content = null;
        if (packet.Payload.Value.TryGetProperty("content", out var contentProp) &&
            contentProp.ValueKind == JsonValueKind.String)
        {
            content = contentProp.GetString();
        }

        var msgType = MessageTypes.Text;
        if (packet.Payload.Value.TryGetProperty("msgType", out var typeProp) &&
            typeProp.ValueKind == JsonValueKind.String)
        {
            var rawType = typeProp.GetString()?.Trim().ToUpperInvariant();
            if (rawType is MessageTypes.Text or MessageTypes.Image or MessageTypes.File or MessageTypes.Voice or MessageTypes.Video)
            {
                msgType = rawType;
            }
        }

        long? replyToMsgId = TryGetInt64Prop(packet.Payload.Value, "replyToMsgId");
        long? attachmentId = TryGetInt64Prop(packet.Payload.Value, "attachmentId");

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

        Attachment? attachment = null;

        if (msgType is MessageTypes.Image or MessageTypes.File or MessageTypes.Voice or MessageTypes.Video)
        {
            if (!attachmentId.HasValue)
            {
                await SendErrorAsync(conn, "Missing attachmentId");
                return;
            }

            attachment = await db.Attachments.FirstOrDefaultAsync(a =>
                a.Id == attachmentId.Value &&
                a.SessionId == session.Id &&
                a.UploaderId == conn.UserId);

            if (attachment == null)
            {
                await SendErrorAsync(conn, "Attachment not found or access denied");
                return;
            }

            if (attachment.IsImage) msgType = MessageTypes.Image;
            else if (attachment.IsVideo) msgType = MessageTypes.Video;
            else if (attachment.IsAudio) msgType = MessageTypes.Voice;
            else msgType = MessageTypes.File;

            content = string.IsNullOrWhiteSpace(content)
                ? (msgType == MessageTypes.Voice ? "Tin nhắn thoại" : attachment.FileName)
                : content.Trim();
        }
        else
        {
            if (string.IsNullOrWhiteSpace(content))
            {
                await SendErrorAsync(conn, "Message content cannot be empty");
                return;
            }
            content = content.Trim();
            if (content.Length > MaxChatContentLength)
            {
                await SendErrorAsync(conn, $"Tin nhắn không được vượt quá {MaxChatContentLength} ký tự.");
                return;
            }
        }

        Message? replyTarget = null;
        if (replyToMsgId.HasValue)
        {
            replyTarget = await db.Messages
                .Include(m => m.Sender)
                .FirstOrDefaultAsync(m => m.Id == replyToMsgId.Value && m.SessionId == session.Id);

            if (replyTarget == null)
            {
                replyToMsgId = null;
            }
        }

        var recipientId = session.CustomerId == conn.UserId ? session.AgentId : session.CustomerId;
        var recipientOnline = recipientId.HasValue && _connectionManager.IsUserOnline(recipientId.Value);

        Message? message = null;

        // Chong trung lap tin nhan (Idempotency) neu client gui lai tu Outbox luc mang chap chon
        if (!string.IsNullOrWhiteSpace(packet.ClientMsgId))
        {
            message = await db.Messages
                .Include(m => m.Sender)
                .Include(m => m.ReplyToMessage)
                    .ThenInclude(r => r!.Sender)
                .Include(m => m.Attachment)
                .FirstOrDefaultAsync(m =>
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
                MsgType = msgType,
                Status = recipientOnline ? MessageStatuses.Delivered : MessageStatuses.Sent,
                CreatedAt = DateTime.UtcNow,
                ReplyToMsgId = replyToMsgId,
                AttachmentId = attachment?.Id
            };
            db.Messages.Add(message);
            await db.SaveChangesAsync();

            message.ReplyToMessage = replyTarget;
            message.Attachment = attachment;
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

        var senderAvatarUpdatedAt = await db.Users
            .AsNoTracking()
            .Where(u => u.Id == conn.UserId)
            .Select(u => u.AvatarUpdatedAt)
            .FirstOrDefaultAsync();
        var senderAvatarUrl = ChatDtoMapper.BuildAvatarUrl(conn.UserId, senderAvatarUpdatedAt);

        var msgDto = ChatDtoMapper.ToMessageDto(message, null, conn.FullName, conn.Role, senderAvatarUrl);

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

        // Khi Nhan vien gui tin nhan dau tien trong phien -> tu dong dung Auto-Reply Bot (bot_active = false)
        if (conn.Role == UserRoles.Agent && session.AgentId == conn.UserId && session.BotActive)
        {
            session.BotActive = false;
            await db.SaveChangesAsync();

            var botStoppedPacket = new ChatPacket
            {
                Type = PacketTypes.SessionUpdated,
                SessionId = session.Id,
                SenderId = conn.UserId,
                SenderName = conn.FullName,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(new
                {
                    sessionId = session.Id,
                    botActive = false,
                    status = session.Status
                }, JsonOptions)
            };

            await _connectionManager.SendToUserAsync(session.CustomerId, botStoppedPacket);
            await _connectionManager.SendToUserAsync(conn.UserId, botStoppedPacket);
        }

        // Neu Chatbot van dang hoat dong (bot_active = true, ke ca khi da phan cong nhung nhan vien chua nhan tin dau tien)
        if (session.BotActive && conn.Role == UserRoles.Customer && msgType == MessageTypes.Text)
        {
            var botUser = await db.Users.FirstOrDefaultAsync(u => u.Username == AutoReplyBotService.BotUsername);
            if (botUser != null)
            {
                // Gioi han toi da 10 luot goi Groq AI tren moi phien chat de tranh bi spam ton phi API
                var botReplyCount = await db.Messages.CountAsync(m =>
                    m.SessionId == session.Id && m.SenderId == botUser.Id);

                string replyText;
                if (botReplyCount >= MaxAiRepliesPerSession)
                {
                    replyText = session.AgentId.HasValue
                        ? "Bạn đã dùng hết lượt hỏi nhanh với Trợ lý ảo trong phiên này. Nhân viên phụ trách đã nhận thông báo và sẽ phản hồi trực tiếp cho bạn ngay!"
                        : "Bạn đã dùng hết lượt hỏi nhanh với Trợ lý ảo trong phiên này. Vui lòng bấm chọn phòng ban (PM · BA · Dev · QA) bên dưới để gặp trực tiếp nhân viên hỗ trợ nhé!";
                }
                else
                {
                    var customerProjects = await db.CustomerProjects
                        .AsNoTracking()
                        .Where(p => p.CustomerId == session.CustomerId)
                        .OrderBy(p => p.Id)
                        .ToListAsync();

                    var recentMsgs = await db.Messages
                        .AsNoTracking()
                        .Include(m => m.Sender)
                        .Where(m => m.SessionId == session.Id)
                        .OrderByDescending(m => m.Id)
                        .Take(6)
                        .OrderBy(m => m.Id)
                        .ToListAsync();

                    replyText = await _botService.GenerateReplyAsync(
                        content,
                        session.Department,
                        session.ProjectName,
                        customerProjects,
                        recentMsgs);
                }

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

                var botDto = ChatDtoMapper.ToMessageDto(botMsg, null, botUser.FullName, "BOT");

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
                // Dong bo ca tin nhan Bot cho nhan vien duoc phan cong de nam ro ngu canh
                if (session.AgentId.HasValue && session.AgentId.Value != session.CustomerId)
                {
                    await _connectionManager.SendToUserAsync(session.AgentId.Value, botOutbound);
                }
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
    /// Thu hoi tin nhan theo 2 che do giong Messenger:
    /// - SELF: chi an o phia nguoi goi (luu message_hidden_for), doi phuong van thay binh thuong
    /// - EVERYONE: thu hoi ca 2 ben, xoa noi dung/tep va de lai thong bao "Tin nhan da duoc thu hoi"
    /// </summary>
    private async Task HandleMsgRecallAsync(WebSocketConnection conn, ChatPacket packet)
    {
        if (!packet.SessionId.HasValue || packet.Payload == null) return;
        var messageId = TryGetInt64Prop(packet.Payload.Value, "messageId");
        if (!messageId.HasValue) return;

        var scope = "EVERYONE";
        if (packet.Payload.Value.TryGetProperty("scope", out var scopeProp) &&
            scopeProp.ValueKind == JsonValueKind.String)
        {
            var rawScope = scopeProp.GetString()?.Trim().ToUpperInvariant();
            if (rawScope == "SELF" || rawScope == "EVERYONE")
            {
                scope = rawScope;
            }
        }

        using var scopeFactory = _scopeFactory.CreateScope();
        var db = scopeFactory.ServiceProvider.GetRequiredService<AppDbContext>();

        var session = await db.ChatSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == packet.SessionId.Value);
        if (session == null)
        {
            await SendErrorAsync(conn, "Không tìm thấy phiên hỗ trợ.");
            return;
        }

        if (session.CustomerId != conn.UserId && session.AgentId != conn.UserId)
        {
            await SendErrorAsync(conn, "Bạn không phải thành viên của phiên chat này.");
            return;
        }

        var message = await db.Messages.FirstOrDefaultAsync(m =>
            m.Id == messageId.Value && m.SessionId == session.Id);

        if (message == null || message.MsgType == MessageTypes.System)
        {
            await SendErrorAsync(conn, "Không thể thu hồi tin nhắn này.");
            return;
        }

        // Che do 1: Thu hoi / go rieng o phia minh (cho phep ca tin doi phuong va tin da thu hoi)
        if (scope == "SELF")
        {
            var alreadyHidden = await db.MessageHiddenFors.AnyAsync(h =>
                h.MessageId == message.Id && h.UserId == conn.UserId);

            if (!alreadyHidden)
            {
                db.MessageHiddenFors.Add(new MessageHiddenFor
                {
                    MessageId = message.Id,
                    UserId = conn.UserId,
                    HiddenAt = DateTime.UtcNow
                });
                await db.SaveChangesAsync();
            }

            // Chi gui ve chinh nguoi thuc hien (dong bo nhieu tab/thiet bi cua minh)
            await _connectionManager.SendToUserAsync(conn.UserId, new ChatPacket
            {
                Type = PacketTypes.MsgRecall,
                SessionId = session.Id,
                SenderId = conn.UserId,
                Timestamp = DateTime.UtcNow,
                Payload = JsonSerializer.SerializeToElement(new
                {
                    sessionId = session.Id,
                    messageId = message.Id,
                    scope = "SELF"
                }, JsonOptions)
            });
            return;
        }

        // Che do 2: Thu hoi voi ca 2 ben (chi chu tin nhan va phien chua dong)
        if (session.Status == SessionStatuses.Closed)
        {
            await SendErrorAsync(conn, "Không thể thu hồi tin nhắn với mọi người ở phiên đã đóng.");
            return;
        }

        if (message.SenderId != conn.UserId)
        {
            await SendErrorAsync(conn, "Bạn chỉ có thể thu hồi tin nhắn của chính mình với mọi người.");
            return;
        }

        if (message.IsRecalled) return;

        message.IsRecalled = true;
        message.IsPinned = false;
        message.Content = string.Empty;
        message.AttachmentId = null;
        await db.SaveChangesAsync();

        await BroadcastToSessionParticipantsAsync(session, new ChatPacket
        {
            Type = PacketTypes.MsgRecall,
            SessionId = session.Id,
            SenderId = conn.UserId,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new
            {
                sessionId = session.Id,
                messageId = message.Id,
                isRecalled = true,
                scope = "EVERYONE"
            }, JsonOptions)
        });
    }

    /// <summary>
    /// Chinh sua tin nhan TEXT cua chinh nguoi gui trong vong 15 phut ke tu luc gui
    /// </summary>
    private async Task HandleMsgEditAsync(WebSocketConnection conn, ChatPacket packet)
    {
        if (!packet.SessionId.HasValue || packet.Payload == null) return;
        var messageId = TryGetInt64Prop(packet.Payload.Value, "messageId");
        if (!messageId.HasValue) return;

        string? newContent = null;
        if (packet.Payload.Value.TryGetProperty("content", out var contentProp) &&
            contentProp.ValueKind == JsonValueKind.String)
        {
            newContent = contentProp.GetString();
        }

        if (string.IsNullOrWhiteSpace(newContent))
        {
            await SendErrorAsync(conn, "Nội dung chỉnh sửa không được để trống.");
            return;
        }

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var session = await db.ChatSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == packet.SessionId.Value);
        if (session == null || session.Status == SessionStatuses.Closed)
        {
            await SendErrorAsync(conn, "Không thể chỉnh sửa tin nhắn ở phiên đã đóng.");
            return;
        }

        var message = await db.Messages.FirstOrDefaultAsync(m =>
            m.Id == messageId.Value && m.SessionId == session.Id);

        if (message == null || message.SenderId != conn.UserId || message.MsgType != MessageTypes.Text || message.IsRecalled)
        {
            await SendErrorAsync(conn, "Không thể chỉnh sửa tin nhắn này.");
            return;
        }

        if ((DateTime.UtcNow - message.CreatedAt).TotalMinutes > 15)
        {
            await SendErrorAsync(conn, "Chỉ có thể chỉnh sửa tin nhắn trong vòng 15 phút.");
            return;
        }

        message.Content = newContent.Trim();
        message.EditedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        await BroadcastToSessionParticipantsAsync(session, new ChatPacket
        {
            Type = PacketTypes.MsgEdit,
            SessionId = session.Id,
            SenderId = conn.UserId,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new
            {
                sessionId = session.Id,
                messageId = message.Id,
                content = message.Content,
                editedAt = message.EditedAt
            }, JsonOptions)
        });
    }

    /// <summary>
    /// Tha/doi/go cam xuc (Reaction) tren mot tin nhan trong phien
    /// </summary>
    private async Task HandleMsgReactionAsync(WebSocketConnection conn, ChatPacket packet)
    {
        if (!packet.SessionId.HasValue || packet.Payload == null) return;
        var messageId = TryGetInt64Prop(packet.Payload.Value, "messageId");
        if (!messageId.HasValue) return;

        string? emoji = null;
        if (packet.Payload.Value.TryGetProperty("emoji", out var emojiProp) &&
            emojiProp.ValueKind == JsonValueKind.String)
        {
            emoji = emojiProp.GetString()?.Trim();
        }

        if (string.IsNullOrEmpty(emoji) || !AllowedReactions.Contains(emoji))
        {
            await SendErrorAsync(conn, "Biểu tượng cảm xúc không hợp lệ.");
            return;
        }

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var session = await db.ChatSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == packet.SessionId.Value);
        if (session == null || session.Status == SessionStatuses.Closed) return;
        if (session.CustomerId != conn.UserId && session.AgentId != conn.UserId) return;

        var message = await db.Messages.AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == messageId.Value && m.SessionId == session.Id && !m.IsRecalled);
        if (message == null || message.MsgType == MessageTypes.System) return;

        var existing = await db.MessageReactions
            .FirstOrDefaultAsync(r => r.MessageId == message.Id && r.UserId == conn.UserId);

        if (existing != null)
        {
            if (existing.Emoji == emoji)
            {
                db.MessageReactions.Remove(existing);
            }
            else
            {
                existing.Emoji = emoji;
                existing.CreatedAt = DateTime.UtcNow;
            }
        }
        else
        {
            db.MessageReactions.Add(new MessageReaction
            {
                MessageId = message.Id,
                UserId = conn.UserId,
                Emoji = emoji,
                CreatedAt = DateTime.UtcNow
            });
        }

        await db.SaveChangesAsync();

        var lookup = await ChatDtoMapper.LoadReactionLookupAsync(db, new List<long> { message.Id });
        var reactions = lookup.TryGetValue(message.Id, out var list) ? list : new List<ReactionDto>();

        await BroadcastToSessionParticipantsAsync(session, new ChatPacket
        {
            Type = PacketTypes.MsgReaction,
            SessionId = session.Id,
            SenderId = conn.UserId,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new
            {
                sessionId = session.Id,
                messageId = message.Id,
                reactions
            }, JsonOptions)
        });
    }

    /// <summary>
    /// Ghim hoac bo ghim mot tin nhan quan trong trong phien (dong bo real-time 2 phia)
    /// </summary>
    private async Task HandleMsgPinAsync(WebSocketConnection conn, ChatPacket packet)
    {
        if (!packet.SessionId.HasValue || packet.Payload == null) return;
        var messageId = TryGetInt64Prop(packet.Payload.Value, "messageId");
        if (!messageId.HasValue) return;

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var session = await db.ChatSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == packet.SessionId.Value);
        if (session == null || session.Status == SessionStatuses.Closed) return;
        if (session.CustomerId != conn.UserId && session.AgentId != conn.UserId) return;

        var message = await db.Messages.FirstOrDefaultAsync(m =>
            m.Id == messageId.Value && m.SessionId == session.Id && !m.IsRecalled && m.MsgType != MessageTypes.System);
        if (message == null) return;

        if (packet.Payload.Value.TryGetProperty("isPinned", out var pinProp) &&
            (pinProp.ValueKind == JsonValueKind.True || pinProp.ValueKind == JsonValueKind.False))
        {
            message.IsPinned = pinProp.GetBoolean();
        }
        else
        {
            message.IsPinned = !message.IsPinned;
        }

        await db.SaveChangesAsync();

        await BroadcastToSessionParticipantsAsync(session, new ChatPacket
        {
            Type = PacketTypes.MsgPin,
            SessionId = session.Id,
            SenderId = conn.UserId,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new
            {
                sessionId = session.Id,
                messageId = message.Id,
                isPinned = message.IsPinned
            }, JsonOptions)
        });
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
            var agentDept = await db.Users
                .AsNoTracking()
                .Where(u => u.Id == conn.UserId)
                .Select(u => u.Department)
                .FirstOrDefaultAsync();

            userSessionsQuery = userSessionsQuery.Where(s =>
                s.AgentId == conn.UserId ||
                (s.Status == SessionStatuses.Waiting &&
                 s.AgentId == null &&
                 agentDept != null &&
                 s.Department == agentDept));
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

        var missedQuery = db.Messages
            .Where(m => activeSessionIds.Contains(m.SessionId)
                        && m.Id > lastServerMsgId
                        && !db.MessageHiddenFors.Any(h => h.MessageId == m.Id && h.UserId == conn.UserId))
            .OrderBy(m => m.Id);

        var missedMessages = await ChatDtoMapper.LoadMessageDtosAsync(db, missedQuery);

        var queuePositions = await _queueService.ComputeQueuePositionsAsync(db);
        var sessionDtos = new List<SessionDto>();
        foreach (var s in sessions)
        {
            var lastMsg = await db.Messages
                .Where(m => m.SessionId == s.Id
                            && !db.MessageHiddenFors.Any(h => h.MessageId == m.Id && h.UserId == conn.UserId))
                .OrderByDescending(m => m.Id)
                .FirstOrDefaultAsync();

            queuePositions.TryGetValue(s.Id, out var qPos);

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
                ChatDtoMapper.FormatLastMessagePreview(lastMsg),
                lastMsg?.CreatedAt,
                s.Rating,
                s.RatingComment,
                ChatDtoMapper.BuildAvatarUrl(s.CustomerId, s.Customer?.AvatarUpdatedAt),
                s.AgentId.HasValue ? ChatDtoMapper.BuildAvatarUrl(s.AgentId.Value, s.Agent?.AvatarUpdatedAt) : null,
                s.Department,
                s.ProjectName,
                s.BotActive,
                qPos > 0 ? qPos : null,
                s.QueuedAt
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
            .Include(s => s.Customer)
            .Include(s => s.Agent)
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

            // Tu dong bat/tat Chatbot theo trang thai Online/Offline cua nhan vien phu trach.
            // Rieng lan dau vao phien (nhan vien chua tung tra loi tin nao) -> giu nguyen Bot bat cho toi khi nhan vien nhan tin dau tien.
            if (user.Role == UserRoles.Agent &&
                session.AgentId == userId &&
                session.Status == SessionStatuses.Active)
            {
                var hasAgentReplied = await db.Messages.AnyAsync(m =>
                    m.SessionId == session.Id &&
                    m.SenderId == userId &&
                    m.MsgType != MessageTypes.System);

                if (hasAgentReplied && ((!isOnline && !session.BotActive) || (isOnline && session.BotActive)))
                {
                    session.BotActive = !isOnline;
                    var sysContent = isOnline
                        ? $"Nhân viên {user.FullName} đã trực tuyến trở lại — Trợ lý AI đã tạm dừng."
                        : $"Nhân viên {user.FullName} hiện đang ngoại tuyến — Trợ lý AI tạm thời hỗ trợ bạn cho đến khi nhân viên trực tuyến lại.";

                    var sysMsg = new Message
                    {
                        SessionId = session.Id,
                        SenderId = userId,
                        Sender = user,
                        Content = sysContent,
                        MsgType = MessageTypes.System,
                        Status = MessageStatuses.Sent,
                        CreatedAt = DateTime.UtcNow
                    };
                    db.Messages.Add(sysMsg);
                    await db.SaveChangesAsync();

                    var updatedDto = new SessionDto(
                        session.Id,
                        session.CustomerId,
                        session.Customer?.FullName ?? "Khách hàng",
                        _connectionManager.IsUserOnline(session.CustomerId),
                        session.AgentId,
                        session.Agent?.FullName,
                        isOnline,
                        session.Status,
                        session.CreatedAt,
                        session.ClosedAt,
                        ChatDtoMapper.FormatLastMessagePreview(sysMsg),
                        sysMsg.CreatedAt,
                        session.Rating,
                        session.RatingComment,
                        ChatDtoMapper.BuildAvatarUrl(session.CustomerId, session.Customer?.AvatarUpdatedAt),
                        ChatDtoMapper.BuildAvatarUrl(userId, user.AvatarUpdatedAt),
                        session.Department,
                        session.ProjectName,
                        session.BotActive
                    );

                    var sysMsgDto = ChatDtoMapper.ToMessageDto(sysMsg);
                    var sessionUpdatedPacket = new ChatPacket
                    {
                        Type = PacketTypes.SessionUpdated,
                        SessionId = session.Id,
                        SenderId = userId,
                        SenderName = user.FullName,
                        ServerMsgId = sysMsg.Id,
                        Timestamp = DateTime.UtcNow,
                        Payload = JsonSerializer.SerializeToElement(new
                        {
                            session = updatedDto,
                            systemMessage = sysMsgDto
                        }, JsonOptions)
                    };

                    await BroadcastToSessionParticipantsAsync(session, sessionUpdatedPacket);
                }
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
        else if (user.Role == UserRoles.Agent && isOnline)
        {
            // Nhan vien vua Online -> tu dong day khach dau hang doi FIFO neu con slot (< 5)
            await _queueService.TryDispatchQueuedSessionsForAgentAsync(db, userId);
        }
    }

    private async Task BroadcastToSessionParticipantsAsync(ChatSession session, ChatPacket packet)
    {
        await _connectionManager.SendToUserAsync(session.CustomerId, packet);
        if (session.AgentId.HasValue && session.AgentId.Value != session.CustomerId)
        {
            await _connectionManager.SendToUserAsync(session.AgentId.Value, packet);
        }
    }

    private static long? TryGetInt64Prop(JsonElement obj, string propName)
    {
        if (obj.TryGetProperty(propName, out var prop) &&
            prop.ValueKind == JsonValueKind.Number &&
            prop.TryGetInt64(out var val))
        {
            return val;
        }
        return null;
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
