using System.Net.WebSockets;

namespace LiveChat.Api.Services;

/// <summary>
/// Dich vu nen dinh ky kiem tra Heartbeat (PING/PONG) de phat hien ket noi chet dot ngot
/// </summary>
public class HeartbeatMonitorService : BackgroundService
{
    private static readonly TimeSpan CheckInterval = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan HeartbeatTimeout = TimeSpan.FromSeconds(25);

    private readonly ConnectionManager _connectionManager;
    private readonly ILogger<HeartbeatMonitorService> _logger;

    public HeartbeatMonitorService(ConnectionManager connectionManager, ILogger<HeartbeatMonitorService> logger)
    {
        _connectionManager = connectionManager;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            await Task.Delay(CheckInterval, stoppingToken);

            var staleConnections = _connectionManager.GetTimedOutConnections(HeartbeatTimeout).ToList();
            foreach (var conn in staleConnections)
            {
                _logger.LogWarning("Heartbeat timeout for userId={UserId}, connId={ConnId}. Aborting socket.",
                    conn.UserId, conn.ConnectionId);
                try
                {
                    if (conn.Socket.State == WebSocketState.Open)
                    {
                        conn.Socket.Abort();
                    }
                }
                catch
                {
                    // Bo qua loi khi abort socket da dong
                }
            }
        }
    }
}
