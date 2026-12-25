using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;

namespace LiveChat.Api.Services;

/// <summary>
/// Dai dien cho 1 ket noi WebSocket cu the cua mot Client dang hoat dong
/// </summary>
public class WebSocketConnection
{
    public string ConnectionId { get; } = Guid.NewGuid().ToString("N");
    public string SessionId { get; init; } = string.Empty;
    public long UserId { get; init; }
    public string Role { get; init; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string RemoteIp { get; init; } = "unknown";
    public WebSocket Socket { get; init; } = null!;
    public SemaphoreSlim SendLock { get; } = new(1, 1);
    public DateTime ConnectedAtUtc { get; init; } = DateTime.UtcNow;
    public DateTime LastHeartbeatUtc { get; set; } = DateTime.UtcNow;

    // Thong ke luu luong va do tre (RTT) tren tung ket noi Socket
    public long PacketsReceived;
    public long PacketsSent;
    public long BytesReceived;
    public long BytesSent;
    public int? LastRttMs { get; set; }

    // Sliding window cho Rate Limiting goi CHAT_MSG chong spam/flood
    public object RateLimitLock { get; } = new();
    public Queue<long> ChatMsgTimestampsMs { get; } = new();
}

/// <summary>
/// Quan ly da ket noi WebSocket an toan luong (tuong duong bang anh xa Client tren Server trong LTM)
/// </summary>
public class ConnectionManager
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    // Moi userId co the mo nhieu tab/thiet bi: userId -> (connectionId -> WebSocketConnection)
    private readonly ConcurrentDictionary<long, ConcurrentDictionary<string, WebSocketConnection>> _userConnections = new();

    // Bo dem thong ke goi tin, luu luong bytes va rate limit toan cuc an toan da luong
    private long _totalPacketsReceived;
    private long _totalPacketsSent;
    private long _totalBytesReceived;
    private long _totalBytesSent;
    private long _totalRateLimitedPackets;

    public WebSocketConnection AddConnection(long userId, string role, string fullName, string remoteIp, WebSocket socket, string sessionId = "")
    {
        var conn = new WebSocketConnection
        {
            SessionId = sessionId,
            UserId = userId,
            Role = role,
            FullName = fullName,
            RemoteIp = remoteIp,
            Socket = socket,
            ConnectedAtUtc = DateTime.UtcNow,
            LastHeartbeatUtc = DateTime.UtcNow
        };

        var userBucket = _userConnections.GetOrAdd(userId, _ => new ConcurrentDictionary<string, WebSocketConnection>());
        userBucket[conn.ConnectionId] = conn;
        return conn;
    }

    /// <summary>
    /// Kiem tra xem user co dang online o mot phien dang nhap (sid) khac hay khong
    /// </summary>
    public bool HasOtherSessionOnline(long userId, string currentSessionId)
    {
        if (!_userConnections.TryGetValue(userId, out var bucket) || bucket.IsEmpty)
        {
            return false;
        }

        return bucket.Values.Any(c =>
            c.Socket.State == WebSocketState.Open &&
            !string.Equals(c.SessionId, currentSessionId, StringComparison.Ordinal));
    }

    /// <summary>
    /// Thay the socket cu cua cung 1 phien dang nhap (khi F5/mo tab moi) de dam bao luon chi co 1 ket noi duy nhat
    /// </summary>
    public async Task ReplaceSameSessionConnectionsAsync(long userId, string currentSessionId, string keepConnectionId)
    {
        if (!_userConnections.TryGetValue(userId, out var bucket))
        {
            return;
        }

        var oldConns = bucket.Values
            .Where(c => c.ConnectionId != keepConnectionId &&
                        string.Equals(c.SessionId, currentSessionId, StringComparison.Ordinal))
            .ToList();

        foreach (var old in oldConns)
        {
            bucket.TryRemove(old.ConnectionId, out _);
            try
            {
                if (old.Socket.State == WebSocketState.Open || old.Socket.State == WebSocketState.CloseReceived)
                {
                    await old.Socket.CloseAsync(WebSocketCloseStatus.NormalClosure, "REPLACED_BY_NEW_TAB", CancellationToken.None);
                }
            }
            catch
            {
                // Bo qua neu socket cu da dong
            }
        }
    }

    /// <summary>
    /// Dong toan bo ket noi WebSocket cua user ngay khi dang xuat de giai phong trang thai Online
    /// </summary>
    public async Task CloseAllUserConnectionsAsync(long userId, string reason = "LOGOUT")
    {
        if (!_userConnections.TryRemove(userId, out var bucket))
        {
            return;
        }

        foreach (var conn in bucket.Values)
        {
            try
            {
                if (conn.Socket.State == WebSocketState.Open || conn.Socket.State == WebSocketState.CloseReceived)
                {
                    await conn.Socket.CloseAsync(WebSocketCloseStatus.NormalClosure, reason, CancellationToken.None);
                }
            }
            catch
            {
                // Bo qua loi dong socket
            }
        }
    }

    public void IncrementReceived() => Interlocked.Increment(ref _totalPacketsReceived);

    public void RecordReceived(WebSocketConnection conn, int byteCount)
    {
        Interlocked.Increment(ref _totalPacketsReceived);
        Interlocked.Add(ref _totalBytesReceived, byteCount);
        Interlocked.Increment(ref conn.PacketsReceived);
        Interlocked.Add(ref conn.BytesReceived, byteCount);
    }

    public void UpdateRtt(WebSocketConnection conn, int? rttMs)
    {
        if (rttMs.HasValue && rttMs.Value >= 0 && rttMs.Value <= 60000)
        {
            conn.LastRttMs = rttMs.Value;
        }
    }

    /// <summary>
    /// Gioi han toc do gui goi CHAT_MSG theo cua so truot (Sliding Window) tren tung ket noi de chong flood/DoS
    /// </summary>
    public bool TryConsumeChatRateLimit(WebSocketConnection conn, int maxMessages = 10, int windowSeconds = 5)
    {
        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var windowMs = windowSeconds * 1000L;

        lock (conn.RateLimitLock)
        {
            while (conn.ChatMsgTimestampsMs.Count > 0 && nowMs - conn.ChatMsgTimestampsMs.Peek() > windowMs)
            {
                conn.ChatMsgTimestampsMs.Dequeue();
            }

            if (conn.ChatMsgTimestampsMs.Count >= maxMessages)
            {
                Interlocked.Increment(ref _totalRateLimitedPackets);
                return false;
            }

            conn.ChatMsgTimestampsMs.Enqueue(nowMs);
            return true;
        }
    }

    /// <summary>
    /// Xoa ket noi va tra ve true neu day la ket noi cuoi cung cua user (user chuyen sang Offline)
    /// </summary>
    public bool RemoveConnection(long userId, string connectionId)
    {
        if (!_userConnections.TryGetValue(userId, out var userBucket))
        {
            return true;
        }

        userBucket.TryRemove(connectionId, out _);

        if (userBucket.IsEmpty)
        {
            _userConnections.TryRemove(userId, out _);
            return true;
        }

        return false;
    }

    public bool IsUserOnline(long userId)
    {
        return _userConnections.TryGetValue(userId, out var bucket) && !bucket.IsEmpty;
    }

    public void TouchHeartbeat(WebSocketConnection conn)
    {
        conn.LastHeartbeatUtc = DateTime.UtcNow;
    }

    public void UpdateUserFullName(long userId, string fullName)
    {
        if (!_userConnections.TryGetValue(userId, out var bucket)) return;
        foreach (var conn in bucket.Values)
        {
            conn.FullName = fullName;
        }
    }

    public IEnumerable<WebSocketConnection> GetTimedOutConnections(TimeSpan timeout)
    {
        var threshold = DateTime.UtcNow - timeout;
        foreach (var bucket in _userConnections.Values)
        {
            foreach (var conn in bucket.Values)
            {
                if (conn.LastHeartbeatUtc < threshold)
                {
                    yield return conn;
                }
            }
        }
    }

    public object GetMonitorSnapshot()
    {
        var activeConnections = _userConnections.Values
            .SelectMany(b => b.Values)
            .OrderByDescending(c => c.ConnectedAtUtc)
            .Select(c => new
            {
                connectionId = c.ConnectionId[..8],
                userId = c.UserId,
                fullName = c.FullName,
                role = c.Role,
                remoteIp = c.RemoteIp,
                state = c.Socket.State.ToString(),
                connectedAtUtc = c.ConnectedAtUtc,
                lastHeartbeatUtc = c.LastHeartbeatUtc,
                packetsReceived = Interlocked.Read(ref c.PacketsReceived),
                packetsSent = Interlocked.Read(ref c.PacketsSent),
                bytesReceived = Interlocked.Read(ref c.BytesReceived),
                bytesSent = Interlocked.Read(ref c.BytesSent),
                lastRttMs = c.LastRttMs
            })
            .ToList();

        return new
        {
            serverTimeUtc = DateTime.UtcNow,
            activeSocketCount = activeConnections.Count,
            onlineUserCount = _userConnections.Count,
            totalPacketsReceived = Interlocked.Read(ref _totalPacketsReceived),
            totalPacketsSent = Interlocked.Read(ref _totalPacketsSent),
            totalBytesReceived = Interlocked.Read(ref _totalBytesReceived),
            totalBytesSent = Interlocked.Read(ref _totalBytesSent),
            totalRateLimitedPackets = Interlocked.Read(ref _totalRateLimitedPackets),
            connections = activeConnections
        };
    }

    public async Task SendPacketAsync(WebSocketConnection conn, object packet, CancellationToken ct = default)
    {
        if (conn.Socket.State != WebSocketState.Open)
        {
            return;
        }

        var json = JsonSerializer.Serialize(packet, JsonOptions);
        var bytes = Encoding.UTF8.GetBytes(json);

        // Khoa SendLock de tranh 2 luong cung goi SendAsync tren 1 WebSocket gay loi giao thuc
        await conn.SendLock.WaitAsync(ct);
        try
        {
            if (conn.Socket.State == WebSocketState.Open)
            {
                await conn.Socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, ct);
                Interlocked.Increment(ref _totalPacketsSent);
                Interlocked.Add(ref _totalBytesSent, bytes.Length);
                Interlocked.Increment(ref conn.PacketsSent);
                Interlocked.Add(ref conn.BytesSent, bytes.Length);
            }
        }
        catch
        {
            // Bo qua neu socket da dong dot ngot trong luc dang gui
        }
        finally
        {
            conn.SendLock.Release();
        }
    }

    public async Task SendToUserAsync(long userId, object packet, CancellationToken ct = default)
    {
        if (!_userConnections.TryGetValue(userId, out var bucket))
        {
            return;
        }

        var tasks = bucket.Values.Select(conn => SendPacketAsync(conn, packet, ct));
        await Task.WhenAll(tasks);
    }

    public async Task BroadcastToRoleAsync(string role, object packet, CancellationToken ct = default)
    {
        var targets = _userConnections.Values
            .SelectMany(b => b.Values)
            .Where(c => string.Equals(c.Role, role, StringComparison.OrdinalIgnoreCase));

        var tasks = targets.Select(conn => SendPacketAsync(conn, packet, ct));
        await Task.WhenAll(tasks);
    }
}
