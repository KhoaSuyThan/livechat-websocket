using System.Security.Claims;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Controllers;

[ApiController]
public class AttachmentsController : ControllerBase
{
    private const long MaxRegularFileSizeBytes = 10 * 1024 * 1024; // 10 MB cho anh va tep thuong
    private const long MaxVideoSizeBytes = 25 * 1024 * 1024;       // 25 MB cho video tu dien thoai (MP4/MOV/WebM)
    private const long MaxMultipartRequestBytes = 26 * 1024 * 1024; // Cong du phan overhead multipart form

    private static readonly HashSet<string> AllowedImageTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/png",
        "image/jpeg",
        "image/jpg",
        "image/pjpeg",
        "image/gif",
        "image/webp",
        "image/bmp",
        "image/avif"
    };

    private static readonly HashSet<string> AllowedAudioTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "audio/webm",
        "audio/ogg",
        "audio/mp4",
        "audio/x-m4a",
        "audio/mpeg",
        "audio/wav",
        "audio/x-wav"
    };

    private static readonly HashSet<string> AllowedVideoTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "video/mp4",
        "video/quicktime",
        "video/webm",
        "video/x-m4v",
        "video/3gpp",
        "video/mpeg"
    };

    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".png", ".jpg", ".jpeg", ".jfif", ".gif", ".webp", ".bmp", ".avif",
        ".webm", ".ogg", ".m4a", ".mp3", ".wav",
        ".mp4", ".mov", ".m4v", ".3gp",
        ".pdf", ".txt", ".zip", ".csv",
        ".doc", ".docx", ".xls", ".xlsx"
    };

    private readonly AppDbContext _db;
    private readonly JwtService _jwtService;

    public AttachmentsController(AppDbContext db, JwtService jwtService)
    {
        _db = db;
        _jwtService = jwtService;
    }

    [Authorize]
    [HttpPost("/api/sessions/{sessionId:long}/attachments")]
    [RequestSizeLimit(MaxMultipartRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxMultipartRequestBytes)]
    public async Task<ActionResult<AttachmentDto>> Upload(
        long sessionId,
        IFormFile? file,
        [FromForm] int? durationSeconds = null)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Vui lòng chọn tệp hợp lệ." });
        }

        var userId = long.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var session = await _db.ChatSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sessionId);
        if (session == null)
        {
            return NotFound(new { message = "Không tìm thấy phiên chat." });
        }

        if (session.CustomerId != userId && session.AgentId != userId)
        {
            return Forbid();
        }

        if (session.Status == SessionStatuses.Closed)
        {
            return BadRequest(new { message = "Phiên chat đã đóng, không thể tải tệp." });
        }

        var safeName = Path.GetFileName(file.FileName);
        var ext = Path.GetExtension(safeName);
        if (string.IsNullOrWhiteSpace(ext) || !AllowedExtensions.Contains(ext))
        {
            return BadRequest(new { message = "Định dạng tệp không được hỗ trợ." });
        }

        var baseMime = (file.ContentType ?? string.Empty).Split(';')[0].Trim();
        var isImage = AllowedImageTypes.Contains(baseMime) ||
                      ext is ".png" or ".jpg" or ".jpeg" or ".jfif" or ".gif" or ".webp" or ".bmp" or ".avif";

        // Phan biet ro ghi am (.webm co durationSeconds hoac MIME audio/*) voi video (.mp4/.mov/.webm)
        var isAudio = !isImage &&
                      (durationSeconds.HasValue ||
                       AllowedAudioTypes.Contains(baseMime) ||
                       ext is ".ogg" or ".m4a" or ".mp3" or ".wav");

        var isVideo = !isImage && !isAudio &&
                      (AllowedVideoTypes.Contains(baseMime) ||
                       ext is ".mp4" or ".mov" or ".m4v" or ".3gp" or ".webm");

        if (isVideo && file.Length > MaxVideoSizeBytes)
        {
            return BadRequest(new { message = "Dung lượng video vượt quá giới hạn 25 MB." });
        }
        if (!isVideo && file.Length > MaxRegularFileSizeBytes)
        {
            return BadRequest(new { message = "Dung lượng ảnh/tệp vượt quá giới hạn 10 MB." });
        }

        var contentType = isImage
            ? NormalizeImageContentType(ext, baseMime)
            : isAudio
            ? NormalizeAudioContentType(ext, baseMime)
            : isVideo
            ? NormalizeVideoContentType(ext, baseMime)
            : (string.IsNullOrWhiteSpace(baseMime) ? "application/octet-stream" : baseMime);

        await using var ms = new MemoryStream();
        await file.CopyToAsync(ms);

        var attachment = new Attachment
        {
            SessionId = sessionId,
            UploaderId = userId,
            FileName = safeName,
            ContentType = contentType,
            FileSize = file.Length,
            IsImage = isImage,
            IsAudio = isAudio,
            IsVideo = isVideo,
            DurationSeconds = isAudio && durationSeconds is > 0 and <= 600 ? durationSeconds : null,
            Data = ms.ToArray(),
            CreatedAt = DateTime.UtcNow
        };

        _db.Attachments.Add(attachment);
        await _db.SaveChangesAsync();

        return Ok(ChatDtoMapper.ToAttachmentDto(attachment));
    }

    [AllowAnonymous]
    [HttpGet("/api/attachments/{id:long}")]
    public async Task<IActionResult> Download(long id, [FromQuery] bool download = false, [FromQuery] string? token = null)
    {
        var principal = ResolvePrincipal(token);
        if (principal == null)
        {
            return Unauthorized();
        }

        var userIdStr = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        var role = principal.FindFirstValue(ClaimTypes.Role) ?? UserRoles.Customer;
        if (!long.TryParse(userIdStr, out var userId))
        {
            return Unauthorized();
        }

        var attachment = await _db.Attachments
            .Include(a => a.Session)
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == id);

        if (attachment == null || attachment.Session == null)
        {
            return NotFound();
        }

        var session = attachment.Session;
        var canView = session.CustomerId == userId ||
                      session.AgentId == userId ||
                      (role == UserRoles.Agent && session.Status == SessionStatuses.Waiting);

        if (!canView)
        {
            return Forbid();
        }

        Response.Headers.CacheControl = "private, max-age=3600";
        if (download)
        {
            return File(attachment.Data, attachment.ContentType, attachment.FileName);
        }

        if (attachment.IsAudio || attachment.IsVideo)
        {
            // Bat Range processing de iOS Safari va Android Chrome phat/tua duoc Video MP4/MOV va Voice
            return File(attachment.Data, attachment.ContentType, enableRangeProcessing: true);
        }

        if (attachment.IsImage)
        {
            return File(attachment.Data, attachment.ContentType);
        }

        return File(attachment.Data, attachment.ContentType, attachment.FileName);
    }

    private ClaimsPrincipal? ResolvePrincipal(string? queryToken)
    {
        if (User.Identity?.IsAuthenticated == true)
        {
            return User;
        }

        var bearer = Request.Headers.Authorization.FirstOrDefault();
        var rawToken = !string.IsNullOrWhiteSpace(bearer) && bearer.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
            ? bearer["Bearer ".Length..].Trim()
            : queryToken;

        return string.IsNullOrWhiteSpace(rawToken) ? null : _jwtService.ValidateToken(rawToken);
    }

    private static string NormalizeImageContentType(string ext, string rawType) => ext.ToLowerInvariant() switch
    {
        ".png" => "image/png",
        ".jpg" or ".jpeg" or ".jfif" => "image/jpeg",
        ".gif" => "image/gif",
        ".webp" => "image/webp",
        ".bmp" => "image/bmp",
        ".avif" => "image/avif",
        _ => string.IsNullOrWhiteSpace(rawType) ? "application/octet-stream" : rawType
    };

    private static string NormalizeAudioContentType(string ext, string rawType) => ext.ToLowerInvariant() switch
    {
        ".webm" => "audio/webm",
        ".ogg" => "audio/ogg",
        ".m4a" => "audio/mp4",
        ".mp3" => "audio/mpeg",
        ".wav" => "audio/wav",
        _ => string.IsNullOrWhiteSpace(rawType) ? "audio/webm" : rawType
    };

    private static string NormalizeVideoContentType(string ext, string rawType) => ext.ToLowerInvariant() switch
    {
        ".mp4" or ".m4v" => "video/mp4",
        ".mov" => "video/quicktime",
        ".webm" => "video/webm",
        ".3gp" => "video/3gpp",
        _ => string.IsNullOrWhiteSpace(rawType) ? "video/mp4" : rawType
    };
}
