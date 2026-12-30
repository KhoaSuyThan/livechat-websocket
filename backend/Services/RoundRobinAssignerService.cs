using System.Collections.Concurrent;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Services;

/// <summary>
/// Dich vu phan cong phien chat theo chien luoc Least-Loaded + Round-Robin an toan luong theo tung phong ban.
/// Chi chon nhan vien dang Online va chua dat gioi han phien dong thoi (mac dinh 5 khach/nhan vien).
/// Neu tat ca deu ban hoac Offline, tra ve null de phien duoc xep vao Hang doi FIFO.
/// </summary>
public class RoundRobinAssignerService
{
    public const int DefaultMaxConcurrentSessions = 5;

    public static readonly HashSet<string> OfficialAgentUsernames = new(StringComparer.OrdinalIgnoreCase)
    {
        "pm1", "ba1", "dev1", "dev2", "dev3", "qa1", "qa2"
    };

    private readonly ConnectionManager _connectionManager;
    private readonly ConcurrentDictionary<string, long> _lastAssignedAgentByDept = new(StringComparer.OrdinalIgnoreCase);
    private readonly object _lock = new();

    public int MaxConcurrentSessionsPerAgent { get; }

    public RoundRobinAssignerService(ConnectionManager connectionManager, IConfiguration config)
    {
        _connectionManager = connectionManager;
        var envMax = Environment.GetEnvironmentVariable("MAX_CONCURRENT_SESSIONS_PER_AGENT");
        if (int.TryParse(envMax, out var parsedEnv) && parsedEnv > 0)
        {
            MaxConcurrentSessionsPerAgent = parsedEnv;
        }
        else if (int.TryParse(config["LiveChat:MaxConcurrentSessionsPerAgent"], out var parsedCfg) && parsedCfg > 0)
        {
            MaxConcurrentSessionsPerAgent = parsedCfg;
        }
        else
        {
            MaxConcurrentSessionsPerAgent = DefaultMaxConcurrentSessions;
        }
    }

    public async Task<User?> SelectNextAgentAsync(AppDbContext db, string department, long? excludeAgentId = null)
    {
        var dept = SupportDepartments.Normalize(department);

        // Lay danh sach nhan vien co dinh thuoc phong ban, sap xep on dinh theo Id
        var candidates = await db.Users
            .Where(u => u.Role == UserRoles.Agent
                        && u.Department == dept
                        && u.Username != AutoReplyBotService.BotUsername)
            .OrderBy(u => u.Id)
            .ToListAsync();

        // Uu tien loc dung tap 7 nhan vien co dinh neu da duoc seed (bo qua tai khoan legacy agent1/agent2)
        var officialCandidates = candidates
            .Where(u => OfficialAgentUsernames.Contains(u.Username))
            .ToList();

        var pool = officialCandidates.Count > 0 ? officialCandidates : candidates;

        // Neu co chi dinh excludeAgentId (chuyen giao phien) -> loai bo chinh nhan vien hien tai;
        // neu phong ban chi co 1 nguoi (PM, BA) thi pool se rong va tra ve null de bao khong the chuyen trung.
        if (excludeAgentId.HasValue)
        {
            pool = pool.Where(u => u.Id != excludeAgentId.Value).ToList();
        }

        if (pool.Count == 0)
        {
            return null;
        }

        // Chi phan cong cho nhan vien dang Online; neu khong ai Online thi dua khach vao Hang doi FIFO
        var onlinePool = pool.Where(u => _connectionManager.IsUserOnline(u.Id)).ToList();
        if (onlinePool.Count == 0)
        {
            return null;
        }

        var onlineIds = onlinePool.Select(u => u.Id).ToList();

        // Dem so phien ACTIVE hien tai cua tung nhan vien Online trong 1 truy van
        var loadCounts = await db.ChatSessions
            .AsNoTracking()
            .Where(s => s.Status == SessionStatuses.Active && s.AgentId.HasValue && onlineIds.Contains(s.AgentId.Value))
            .GroupBy(s => s.AgentId!.Value)
            .Select(g => new { AgentId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.AgentId, x => x.Count);

        var eligible = onlinePool
            .Select(u => new { User = u, ActiveCount = loadCounts.TryGetValue(u.Id, out var c) ? c : 0 })
            .Where(x => x.ActiveCount < MaxConcurrentSessionsPerAgent)
            .ToList();

        // Tat ca nhan vien Online deu da dat nguong toi da -> dua vao Hang doi FIFO
        if (eligible.Count == 0)
        {
            return null;
        }

        // Uu tien nhan vien it khach nhat (Least-Loaded), hoa nhau thi xoay vong Round-Robin
        var minLoad = eligible.Min(x => x.ActiveCount);
        var leastLoadedPool = eligible
            .Where(x => x.ActiveCount == minLoad)
            .Select(x => x.User)
            .OrderBy(u => u.Id)
            .ToList();

        lock (_lock)
        {
            _lastAssignedAgentByDept.TryGetValue(dept, out var lastId);
            var next = leastLoadedPool.FirstOrDefault(u => u.Id > lastId) ?? leastLoadedPool[0];
            _lastAssignedAgentByDept[dept] = next.Id;
            return next;
        }
    }
}
