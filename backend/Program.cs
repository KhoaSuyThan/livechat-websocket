using LiveChat.Api.Data;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

// Doc bien PORT dong do Render hoac Docker truyen vao
var portEnv = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(portEnv))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{portEnv}");
}

// Ho tro doc DATABASE_URL dinh dang Render (postgres://user:pass@host:port/db) hoac ConnectionString chuan
var connectionString = ResolveConnectionString(builder.Configuration);

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(connectionString));

builder.Services.AddSingleton<JwtService>();
builder.Services.AddSingleton<ConnectionManager>();
builder.Services.AddSingleton<AutoReplyBotService>();
builder.Services.AddSingleton<ChatWebSocketHandler>();
builder.Services.AddHostedService<HeartbeatMonitorService>();

builder.Services.AddControllers();

// Cau hinh JWT Authentication cho REST API
var jwtService = new JwtService(builder.Configuration);
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = jwtService.GetSigningKey(),
            ValidateIssuer = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"] ?? "LiveChat.Api",
            ValidateAudience = true,
            ValidAudience = builder.Configuration["Jwt:Audience"] ?? "LiveChat.Client",
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1)
        };
    });

builder.Services.AddAuthorization();

// Cho phep dev local khi Vite chay o cong 5173
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

var app = builder.Build();

// Tu dong khoi tao schema PostgreSQL va seeding du lieu mau khi ung dung khoi dong
await InitializeDatabaseAsync(app.Services);

app.UseCors();

// Phuc vu React SPA build san trong wwwroot (Single-Origin Deployment)
app.UseDefaultFiles();
app.UseStaticFiles();

app.UseAuthentication();
app.UseAuthorization();

// Bat WebSocket thuan cua ASP.NET Core (khong dung SignalR)
app.UseWebSockets(new WebSocketOptions
{
    KeepAliveInterval = TimeSpan.FromSeconds(15)
});

app.Map("/ws", async (HttpContext context, ChatWebSocketHandler wsHandler) =>
{
    await wsHandler.HandleAsync(context);
});

app.MapControllers();

// Fallback ve index.html cho React Router khi thu muc wwwroot da duoc build
if (Directory.Exists(Path.Combine(app.Environment.ContentRootPath, "wwwroot")))
{
    app.MapFallbackToFile("index.html");
}

app.Run();

static string ResolveConnectionString(IConfiguration config)
{
    var databaseUrl = Environment.GetEnvironmentVariable("DATABASE_URL");
    if (!string.IsNullOrWhiteSpace(databaseUrl) &&
        (databaseUrl.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) ||
         databaseUrl.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)))
    {
        var uri = new Uri(databaseUrl);
        var userInfo = uri.UserInfo.Split(':', 2);
        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = uri.AbsolutePath.TrimStart('/'),
            Username = Uri.UnescapeDataString(userInfo[0]),
            Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : string.Empty,
            SslMode = SslMode.Prefer
        };
        return builder.ConnectionString;
    }

    return config.GetConnectionString("DefaultConnection")
           ?? "Host=localhost;Port=5432;Database=livechat_db;Username=postgres;Password=postgres_password";
}

static async Task InitializeDatabaseAsync(IServiceProvider services)
{
    using var scope = services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();

    // Retry nhe trong truong hop PostgreSQL container dang khoi dong cham hon app
    const int maxRetries = 10;
    for (var attempt = 1; attempt <= maxRetries; attempt++)
    {
        try
        {
            // Tao bang dong bo voi database/init.sql neu chua ton tai
            await db.Database.ExecuteSqlRawAsync(@"
                CREATE TABLE IF NOT EXISTS users (
                    id BIGSERIAL PRIMARY KEY,
                    username VARCHAR(50) UNIQUE NOT NULL,
                    password_hash VARCHAR(255) NOT NULL,
                    full_name VARCHAR(100) NOT NULL,
                    role VARCHAR(20) NOT NULL CHECK (role IN ('CUSTOMER', 'AGENT')),
                    is_online BOOLEAN NOT NULL DEFAULT FALSE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS chat_sessions (
                    id BIGSERIAL PRIMARY KEY,
                    customer_id BIGINT NOT NULL REFERENCES users(id),
                    agent_id BIGINT REFERENCES users(id),
                    status VARCHAR(20) NOT NULL CHECK (status IN ('WAITING', 'ACTIVE', 'CLOSED')),
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    closed_at TIMESTAMPTZ
                );

                CREATE TABLE IF NOT EXISTS messages (
                    id BIGSERIAL PRIMARY KEY,
                    session_id BIGINT NOT NULL REFERENCES chat_sessions(id),
                    sender_id BIGINT NOT NULL REFERENCES users(id),
                    client_msg_id VARCHAR(64),
                    content TEXT NOT NULL,
                    msg_type VARCHAR(20) NOT NULL DEFAULT 'TEXT' CHECK (msg_type IN ('TEXT', 'SYSTEM')),
                    status VARCHAR(20) NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'DELIVERED', 'READ')),
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE INDEX IF NOT EXISTS idx_messages_session_id ON messages(session_id, id);
                CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client_dedup
                    ON messages(session_id, sender_id, client_msg_id)
                    WHERE client_msg_id IS NOT NULL;
            ");

            // Reset trang thai online ve false moi khi server khoi dong lai
            await db.Users.ExecuteUpdateAsync(s => s.SetProperty(u => u.IsOnline, false));

            // Seed tai khoan mau de test/demo ngay lap tuc
            if (!await db.Users.AnyAsync())
            {
                db.Users.AddRange(
                    new User
                    {
                        Username = "agent1",
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword("123456"),
                        FullName = "Nhân viên Minh Anh",
                        Role = UserRoles.Agent
                    },
                    new User
                    {
                        Username = "agent2",
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword("123456"),
                        FullName = "Nhân viên Quốc Bảo",
                        Role = UserRoles.Agent
                    },
                    new User
                    {
                        Username = "customer1",
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword("123456"),
                        FullName = "Khách hàng Thanh Tùng",
                        Role = UserRoles.Customer
                    }
                );
                await db.SaveChangesAsync();
                logger.LogInformation("Seeded default users: agent1, agent2, customer1 (password: 123456).");
            }

            // Dam bao luon co tai khoan he thong system_bot cho Auto-Reply Bot
            if (!await db.Users.AnyAsync(u => u.Username == AutoReplyBotService.BotUsername))
            {
                db.Users.Add(new User
                {
                    Username = AutoReplyBotService.BotUsername,
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString("N")),
                    FullName = AutoReplyBotService.BotDisplayName,
                    Role = UserRoles.Agent,
                    IsOnline = true
                });
                await db.SaveChangesAsync();
                logger.LogInformation("Seeded internal Auto-Reply Bot user.");
            }

            return;
        }
        catch (Exception ex)
        {
            logger.LogWarning("Database init attempt {Attempt}/{Max} failed: {Msg}", attempt, maxRetries, ex.Message);
            if (attempt == maxRetries) throw;
            await Task.Delay(TimeSpan.FromSeconds(2));
        }
    }
}
