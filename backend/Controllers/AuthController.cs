using System.Security.Claims;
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
    private readonly AppDbContext _db;
    private readonly JwtService _jwtService;

    public AuthController(AppDbContext db, JwtService jwtService)
    {
        _db = db;
        _jwtService = jwtService;
    }

    [HttpPost("register")]
    public async Task<ActionResult<AuthResponse>> Register([FromBody] RegisterRequest request)
    {
        var username = request.Username.Trim().ToLowerInvariant();
        if (await _db.Users.AnyAsync(u => u.Username == username))
        {
            return Conflict(new { message = "Tên đăng nhập đã tồn tại." });
        }

        var normalizedRole = string.Equals(request.Role, UserRoles.Agent, StringComparison.OrdinalIgnoreCase)
            ? UserRoles.Agent
            : UserRoles.Customer;

        var user = new User
        {
            Username = username,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
            FullName = request.FullName.Trim(),
            Role = normalizedRole,
            IsOnline = false,
            CreatedAt = DateTime.UtcNow
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var token = _jwtService.GenerateToken(user);
        return Ok(new AuthResponse(token, ToUserDto(user)));
    }

    [HttpPost("login")]
    public async Task<ActionResult<AuthResponse>> Login([FromBody] LoginRequest request)
    {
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

        var token = _jwtService.GenerateToken(user);
        return Ok(new AuthResponse(token, ToUserDto(user)));
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<UserDto>> Me()
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!long.TryParse(userIdStr, out var userId))
        {
            return Unauthorized();
        }

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId);
        if (user == null)
        {
            return NotFound();
        }

        return Ok(ToUserDto(user));
    }

    private static UserDto ToUserDto(User user) =>
        new(user.Id, user.Username, user.FullName, user.Role, user.IsOnline);
}
