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
    public long UserId { get; init; }
    public string Role { get; init; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string RemoteIp { get; init; } = "unknown";
    public WebSocket Socket { get; init; } = null!;
    public SemaphoreSlim SendLock { get; } = new(1, 1);
    public DateTime ConnectedAtUtc { get; init; } = DateTime.UtcNow;
    public DateTime LastHeartbeatUtc { get; set; } = DateTime.UtcNow;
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

    // Bo dem thong ke goi tin toan cuc an toan da luong (dung cho Live Connection Monitor)
    private long _totalPacketsReceived;
    private long _totalPacketsSent;

    public WebSocketConnection AddConnection(long userId, string role, string fullName, string remoteIp, WebSocket socket)
    {
        var conn = new WebSocketConnection
        {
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

    public void IncrementReceived() => Interlocked.Increment(ref _totalPacketsReceived);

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
                lastHeartbeatUtc = c.LastHeartbeatUtc
            })
            .ToList();

        return new
        {
            serverTimeUtc = DateTime.UtcNow,
            activeSocketCount = activeConnections.Count,
            onlineUserCount = _userConnections.Count,
            totalPacketsReceived = Interlocked.Read(ref _totalPacketsReceived),
            totalPacketsSent = Interlocked.Read(ref _totalPacketsSent),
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
