using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using LiveChat.Api.Models;
using Microsoft.IdentityModel.Tokens;

namespace LiveChat.Api.Services;

/// <summary>
/// Tao va xac thuc JWT Token cho ca REST API va WebSocket Handshake
/// </summary>
public class JwtService
{
    private readonly IConfiguration _config;

    public JwtService(IConfiguration config)
    {
        _config = config;
    }

    public string GenerateToken(User user, string? sessionId = null)
    {
        var key = GetSigningKey();
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var sid = string.IsNullOrWhiteSpace(sessionId) ? Guid.NewGuid().ToString("N") : sessionId;

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Name, user.Username),
            new Claim("fullName", user.FullName),
            new Claim(ClaimTypes.Role, user.Role),
            // Ma phien dang nhap duy nhat (sid) de kiem soat 1 thiet bi / 1 tai khoan tai 1 thoi diem
            new Claim("sid", sid)
        };

        var token = new JwtSecurityToken(
            issuer: _config["Jwt:Issuer"] ?? "LiveChat.Api",
            audience: _config["Jwt:Audience"] ?? "LiveChat.Client",
            claims: claims,
            expires: DateTime.UtcNow.AddDays(7),
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public ClaimsPrincipal? ValidateToken(string token)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return null;
        }

        var handler = new JwtSecurityTokenHandler();
        try
        {
            var parameters = new TokenValidationParameters
            {
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = GetSigningKey(),
                ValidateIssuer = true,
                ValidIssuer = _config["Jwt:Issuer"] ?? "LiveChat.Api",
                ValidateAudience = true,
                ValidAudience = _config["Jwt:Audience"] ?? "LiveChat.Client",
                ValidateLifetime = true,
                ClockSkew = TimeSpan.FromMinutes(1)
            };

            return handler.ValidateToken(token, parameters, out _);
        }
        catch
        {
            return null;
        }
    }

    public SymmetricSecurityKey GetSigningKey()
    {
        var secret = _config["Jwt:Secret"] ?? "LiveChatLTMMT_DevSecretKey_2026_MinLength32Chars!";
        // Dam bao do dai key toi thieu 32 bytes cho HMAC-SHA256
        if (Encoding.UTF8.GetByteCount(secret) < 32)
        {
            secret = secret.PadRight(32, '_');
        }
        return new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
    }
}
