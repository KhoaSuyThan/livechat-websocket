using System.Collections.Concurrent;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Services;

/// <summary>
/// Dich vu phan cong phien chat xoay vong (Round-Robin) an toan luong theo tung phong ban.
/// Chi xoay vong trong nhom 7 nhan vien co dinh (1 PM, 1 BA, 3 Dev, 2 QA); uu tien nguoi dang Online.
/// </summary>
public class RoundRobinAssignerService
{
    public static readonly HashSet<string> OfficialAgentUsernames = new(StringComparer.OrdinalIgnoreCase)
    {
        "pm1", "ba1", "dev1", "dev2", "dev3", "qa1", "qa2"
    };

    private readonly ConnectionManager _connectionManager;
    private readonly ConcurrentDictionary<string, long> _lastAssignedAgentByDept = new(StringComparer.OrdinalIgnoreCase);
    private readonly object _lock = new();

    public RoundRobinAssignerService(ConnectionManager connectionManager)
    {
        _connectionManager = connectionManager;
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

        // Uu tien xoay vong trong cac nhan vien dang Online; neu ca phong ban Offline thi van xoay vong de luu thong bao cho ho
        var onlinePool = pool.Where(u => _connectionManager.IsUserOnline(u.Id)).ToList();
        var activePool = onlinePool.Count > 0 ? onlinePool : pool;

        lock (_lock)
        {
            _lastAssignedAgentByDept.TryGetValue(dept, out var lastId);
            var next = activePool.FirstOrDefault(u => u.Id > lastId) ?? activePool[0];
            _lastAssignedAgentByDept[dept] = next.Id;
            return next;
        }
    }
}
