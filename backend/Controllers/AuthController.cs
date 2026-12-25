using System.Collections.Concurrent;
using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private const long MaxAvatarSizeBytes = 2 * 1024 * 1024; // 2 MB
    private const int AuthRateLimitMaxRequests = 15; // Toi da 15 lan login/register moi phut theo IP
    private static readonly ConcurrentDictionary<string, Queue<long>> AuthRateBuckets = new();
    private static readonly Regex EmailRegex = new(@"^[^@\s]+@[^@\s]+\.[^@\s]+$", RegexOptions.Compiled);
    private static readonly Regex PhoneDigitsRegex = new(@"^\d{9,15}$", RegexOptions.Compiled);

    private static readonly HashSet<string> AllowedAvatarExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".png", ".jpg", ".jpeg", ".jfif", ".webp"
    };

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly AppDbContext _db;
    private readonly JwtService _jwtService;
    private readonly ConnectionManager _connectionManager;

    public AuthController(AppDbContext db, JwtService jwtService, ConnectionManager connectionManager)
    {
        _db = db;
        _jwtService = jwtService;
        _connectionManager = connectionManager;
    }

    [HttpPost("register")]
    public async Task<ActionResult<AuthResponse>> Register([FromBody] RegisterRequest request)
    {
        if (!TryConsumeAuthRateLimit())
        {
            return StatusCode(429, new { message = "Thao tác quá nhanh. Vui lòng thử lại sau 1 phút." });
        }

        var username = request.Username.Trim().ToLowerInvariant();
        if (await _db.Users.AnyAsync(u => u.Username == username))
        {
            return Conflict(new { message = "Tên đăng nhập đã tồn tại." });
        }

        // Khoa khong cho tu dang ky tai khoan Nhan vien (doi ngu 7 nhan vien duoc cap co dinh)
        if (string.Equals(request.Role, UserRoles.Agent, StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Tài khoản nhân viên được cấp cố định, chỉ hỗ trợ đăng ký tài khoản Khách hàng." });
        }

        var user = new User
        {
            Username = username,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
            FullName = request.FullName.Trim(),
            Role = UserRoles.Customer,
            Department = null,
            IsOnline = false,
            CreatedAt = DateTime.UtcNow
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var token = _jwtService.GenerateToken(user);
        return Ok(new AuthResponse(token, ChatDtoMapper.ToUserDto(user)));
    }

    [HttpPost("login")]
    public async Task<ActionResult<AuthResponse>> Login([FromBody] LoginRequest request)
    {
        if (!TryConsumeAuthRateLimit())
        {
            return StatusCode(429, new { message = "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi 1 phút rồi thử lại." });
        }

        var username = request.Username.Trim().ToLowerInvariant();
        if (username == AutoReplyBotService.BotUsername)
        {
            return Unauthorized(new { message = "Tài khoản hệ thống không được phép đăng nhập." });
        }

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Username == username);

        if (user == null || !BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash))
        {
            return Unauthorized(new { message = "Sai tên đăng nhập hoặc mật khẩu." });
        }

        // Moi tai khoan chi cho phep 1 nguoi dang nhap tai 1 thoi diem -> chan thiet bi B neu thiet bi A dang Online
        if (_connectionManager.IsUserOnline(user.Id))
        {
            return Conflict(new
            {
                message = "Tài khoản này hiện đang được đăng nhập ở một thiết bị khác. Vui lòng đăng xuất thiết bị cũ rồi thử lại."
            });
        }

        var token = _jwtService.GenerateToken(user);
        return Ok(new AuthResponse(token, ChatDtoMapper.ToUserDto(user)));
    }

    /// <summary>
    /// Cho phep khach hang vao chat truc tiep bang SDT hoac Gmail + Ten/Biet danh (khong can mat khau).
    /// Neu SDT/Gmail da ton tai thi khoi phuc lich su chat va du an cu.
    /// </summary>
    [HttpPost("customer-enter")]
    public async Task<ActionResult<AuthResponse>> CustomerEnter([FromBody] CustomerEnterRequest request)
    {
        if (!TryConsumeAuthRateLimit())
        {
            return StatusCode(429, new { message = "Thao tác quá nhanh. Vui lòng thử lại sau 1 phút." });
        }

        var rawContact = (request.Contact ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(rawContact))
        {
            return BadRequest(new { message = "Vui lòng nhập số điện thoại hoặc địa chỉ Gmail/Email." });
        }

        bool isEmail = rawContact.Contains('@');
        string normalizedContact;
        User? user;

        if (isEmail)
        {
            normalizedContact = rawContact.ToLowerInvariant();
            if (normalizedContact.Length > 120 || !EmailRegex.IsMatch(normalizedContact))
            {
                return BadRequest(new { message = "Địa chỉ Gmail/Email không hợp lệ." });
            }
            user = await _db.Users.FirstOrDefaultAsync(u => u.Email == normalizedContact);
        }
        else
        {
            normalizedContact = NormalizePhone(rawContact);
            if (!PhoneDigitsRegex.IsMatch(normalizedContact))
            {
                return BadRequest(new { message = "Vui lòng nhập số điện thoại (9–15 chữ số) hoặc địa chỉ Gmail/Email hợp lệ." });
            }
            user = await _db.Users.FirstOrDefaultAsync(u => u.Phone == normalizedContact);
        }

        var trimmedName = (request.DisplayName ?? string.Empty).Trim();

        if (user != null)
        {
            if (user.Role != UserRoles.Customer)
            {
                return BadRequest(new { message = "Thông tin liên hệ này không thuộc tài khoản khách hàng." });
            }

            if (!string.IsNullOrEmpty(trimmedName))
            {
                if (trimmedName.Length < 2 || trimmedName.Length > 100)
                {
                    return BadRequest(new { message = "Tên hoặc biệt danh phải từ 2 đến 100 ký tự." });
                }

                if (!string.Equals(user.FullName, trimmedName, StringComparison.Ordinal))
                {
                    user.FullName = trimmedName;
                    await _db.SaveChangesAsync();
                    _connectionManager.UpdateUserFullName(user.Id, user.FullName);
                    await BroadcastProfileUpdatedAsync(user);
                }
            }

            var existingToken = _jwtService.GenerateToken(user);
            return Ok(new AuthResponse(existingToken, ChatDtoMapper.ToUserDto(user)));
        }

        if (trimmedName.Length < 2 || trimmedName.Length > 100)
        {
            return BadRequest(new { message = "Vui lòng nhập tên hoặc biệt danh của bạn (2–100 ký tự)." });
        }

        var newUser = new User
        {
            Username = $"cust_{Guid.NewGuid().ToString("N")[..12]}",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString("N")),
            FullName = trimmedName,
            Role = UserRoles.Customer,
            Department = null,
            Phone = isEmail ? null : normalizedContact,
            Email = isEmail ? normalizedContact : null,
            IsOnline = false,
            CreatedAt = DateTime.UtcNow
        };

        _db.Users.Add(newUser);
        await _db.SaveChangesAsync();

        var newToken = _jwtService.GenerateToken(newUser);
        return Ok(new AuthResponse(newToken, ChatDtoMapper.ToUserDto(newUser)));
    }

    private static string NormalizePhone(string raw)
    {
        var cleaned = raw.Replace(" ", "")
                         .Replace(".", "")
                         .Replace("-", "")
                         .Replace("(", "")
                         .Replace(")", "");
        if (cleaned.StartsWith("+84", StringComparison.Ordinal))
        {
            cleaned = "0" + cleaned[3..];
        }
        else if (cleaned.StartsWith("84", StringComparison.Ordinal) && cleaned.Length == 11)
        {
            cleaned = "0" + cleaned[2..];
        }
        return cleaned;
    }

    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var user = await GetCurrentUserEntityAsync();
        if (user == null)
        {
            return Unauthorized();
        }

        // Giai phong ngay ket noi WebSocket va trang thai Online de co the dang nhap o thiet bi khac
        await _connectionManager.CloseAllUserConnectionsAsync(user.Id, "USER_LOGOUT");
        user.IsOnline = false;
        await _db.SaveChangesAsync();

        return Ok(new { message = "Đã đăng xuất thành công." });
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<UserDto>> Me()
    {
        var user = await GetCurrentUserEntityAsync();
        if (user == null)
        {
            return Unauthorized();
        }

        return Ok(ChatDtoMapper.ToUserDto(user));
    }

    [AllowAnonymous]
    [HttpGet("/api/users/{id:long}/avatar")]
    public async Task<IActionResult> GetAvatar(long id)
    {
        var avatar = await _db.Users
            .AsNoTracking()
            .Where(u => u.Id == id)
            .Select(u => new { u.AvatarData, u.AvatarContentType })
            .FirstOrDefaultAsync();

        if (avatar?.AvatarData == null || avatar.AvatarData.Length == 0)
        {
            return NotFound();
        }

        Response.Headers.CacheControl = "public, max-age=31536000";
        return File(avatar.AvatarData, avatar.AvatarContentType ?? "image/jpeg");
    }

    [Authorize]
    [HttpPost("avatar")]
    [RequestSizeLimit(MaxAvatarSizeBytes)]
    public async Task<ActionResult<UserDto>> UploadAvatar(IFormFile? file)
    {
        var user = await GetCurrentUserEntityAsync();
        if (user == null)
        {
            return Unauthorized();
        }

        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn ảnh đại diện." });
        }

        if (file.Length > MaxAvatarSizeBytes)
        {
            return BadRequest(new { message = "Ảnh đại diện không được vượt quá 2 MB." });
        }

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext) || !AllowedAvatarExtensions.Contains(ext))
        {
            return BadRequest(new { message = "Chỉ hỗ trợ ảnh .png, .jpg, .jpeg, .jfif hoặc .webp." });
        }

        await using var ms = new MemoryStream();
        await file.CopyToAsync(ms);

        user.AvatarData = ms.ToArray();
        user.AvatarContentType = ext.ToLowerInvariant() switch
        {
            ".png" => "image/png",
            ".webp" => "image/webp",
            _ => "image/jpeg"
        };
        user.AvatarUpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();
        await BroadcastProfileUpdatedAsync(user);

        return Ok(ChatDtoMapper.ToUserDto(user));
    }

    [Authorize]
    [HttpDelete("avatar")]
    public async Task<ActionResult<UserDto>> DeleteAvatar()
    {
        var user = await GetCurrentUserEntityAsync();
        if (user == null)
        {
            return Unauthorized();
        }

        user.AvatarData = null;
        user.AvatarContentType = null;
        user.AvatarUpdatedAt = null;

        await _db.SaveChangesAsync();
        await BroadcastProfileUpdatedAsync(user);

        return Ok(ChatDtoMapper.ToUserDto(user));
    }

    [Authorize]
    [HttpPut("profile")]
    public async Task<ActionResult<AuthResponse>> UpdateProfile([FromBody] UpdateProfileRequest request)
    {
        var user = await GetCurrentUserEntityAsync();
        if (user == null)
        {
            return Unauthorized();
        }

        user.FullName = request.FullName.Trim();
        await _db.SaveChangesAsync();

        // Cap nhat ten moi ngay tren cac ket noi WebSocket dang mo cua user
        _connectionManager.UpdateUserFullName(user.Id, user.FullName);
        await BroadcastProfileUpdatedAsync(user);

        // Giu nguyen ma phien (sid) hien tai khi cap nhat ho so
        var currentSid = User.FindFirstValue("sid");
        var newToken = _jwtService.GenerateToken(user, currentSid);
        return Ok(new AuthResponse(newToken, ChatDtoMapper.ToUserDto(user)));
    }

    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
    {
        var user = await GetCurrentUserEntityAsync();
        if (user == null)
        {
            return Unauthorized();
        }

        if (!BCrypt.Net.BCrypt.Verify(request.CurrentPassword, user.PasswordHash))
        {
            return BadRequest(new { message = "Mật khẩu hiện tại không chính xác." });
        }

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
        await _db.SaveChangesAsync();

        return Ok(new { message = "Đổi mật khẩu thành công." });
    }

    private bool TryConsumeAuthRateLimit()
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var bucket = AuthRateBuckets.GetOrAdd(ip, _ => new Queue<long>());

        lock (bucket)
        {
            while (bucket.Count > 0 && nowMs - bucket.Peek() > 60_000)
            {
                bucket.Dequeue();
            }
            if (bucket.Count >= AuthRateLimitMaxRequests)
            {
                return false;
            }
            bucket.Enqueue(nowMs);
            return true;
        }
    }

    private async Task<User?> GetCurrentUserEntityAsync()
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!long.TryParse(userIdStr, out var userId))
        {
            return null;
        }
        return await _db.Users.FirstOrDefaultAsync(u => u.Id == userId);
    }

    /// <summary>
    /// Dong bo real-time Avatar va Ten hien thi moi qua WebSocket toi cac phien lien quan
    /// </summary>
    private async Task BroadcastProfileUpdatedAsync(User user)
    {
        var avatarUrl = ChatDtoMapper.BuildAvatarUrl(user.Id, user.AvatarUpdatedAt);
        var packet = new ChatPacket
        {
            Type = PacketTypes.ProfileUpdated,
            SenderId = user.Id,
            SenderName = user.FullName,
            Timestamp = DateTime.UtcNow,
            Payload = JsonSerializer.SerializeToElement(new
            {
                userId = user.Id,
                fullName = user.FullName,
                role = user.Role,
                avatarUrl
            }, JsonOptions)
        };

        var notifiedUserIds = new HashSet<long> { user.Id };
        await _connectionManager.SendToUserAsync(user.Id, packet);

        var relatedSessions = await _db.ChatSessions
            .AsNoTracking()
            .Where(s => s.CustomerId == user.Id || s.AgentId == user.Id)
            .Select(s => new { s.CustomerId, s.AgentId })
            .ToListAsync();

        foreach (var s in relatedSessions)
        {
            if (notifiedUserIds.Add(s.CustomerId))
            {
                await _connectionManager.SendToUserAsync(s.CustomerId, packet);
            }
            if (user.Role != UserRoles.Customer && s.AgentId.HasValue && notifiedUserIds.Add(s.AgentId.Value))
            {
                await _connectionManager.SendToUserAsync(s.AgentId.Value, packet);
            }
        }

        if (user.Role == UserRoles.Customer)
        {
            await _connectionManager.BroadcastToRoleAsync(UserRoles.Agent, packet);
        }
    }
}
