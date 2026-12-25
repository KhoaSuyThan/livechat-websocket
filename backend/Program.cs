using LiveChat.Api.Data;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

// Tu dong nap file .env (neu ton tai) de ca dotnet run local lan Docker deu nhan duoc GROQ_API_KEY
LoadDotEnvIfExists();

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
builder.Services.AddSingleton<RoundRobinAssignerService>();
builder.Services.AddSingleton<AutoReplyBotService>();
builder.Services.AddSingleton<SessionQueueService>();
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

// Gan cac HTTP Security Headers co ban chong MIME sniffing & Clickjacking
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    await next();
});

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

static void LoadDotEnvIfExists()
{
    var candidates = new[]
    {
        Path.Combine(Directory.GetCurrentDirectory(), ".env"),
        Path.Combine(Directory.GetCurrentDirectory(), "..", ".env"),
        Path.Combine(AppContext.BaseDirectory, ".env")
    };

    foreach (var path in candidates)
    {
        if (!File.Exists(path)) continue;
        foreach (var rawLine in File.ReadAllLines(path))
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line) || line.StartsWith('#')) continue;
            var eqIdx = line.IndexOf('=');
            if (eqIdx <= 0) continue;

            var key = line[..eqIdx].Trim();
            var value = line[(eqIdx + 1)..].Trim().Trim('"', '\'');
            if (!string.IsNullOrEmpty(key) && string.IsNullOrEmpty(Environment.GetEnvironmentVariable(key)))
            {
                Environment.SetEnvironmentVariable(key, value);
            }
        }
        break;
    }
}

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
                    department VARCHAR(20) CHECK (department IS NULL OR department IN ('DEV', 'BA', 'PM', 'QA')),
                    phone VARCHAR(20),
                    email VARCHAR(120),
                    is_online BOOLEAN NOT NULL DEFAULT FALSE,
                    avatar_data BYTEA,
                    avatar_content_type VARCHAR(50),
                    avatar_updated_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS chat_sessions (
                    id BIGSERIAL PRIMARY KEY,
                    customer_id BIGINT NOT NULL REFERENCES users(id),
                    agent_id BIGINT REFERENCES users(id),
                    status VARCHAR(20) NOT NULL CHECK (status IN ('WAITING', 'ACTIVE', 'CLOSED')),
                    department VARCHAR(20) CHECK (department IS NULL OR department IN ('DEV', 'BA', 'PM', 'QA')),
                    project_name VARCHAR(120),
                    bot_active BOOLEAN NOT NULL DEFAULT TRUE,
                    queued_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    closed_at TIMESTAMPTZ,
                    rating SMALLINT CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
                    rating_comment TEXT
                );

                CREATE TABLE IF NOT EXISTS attachments (
                    id BIGSERIAL PRIMARY KEY,
                    session_id BIGINT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
                    uploader_id BIGINT NOT NULL REFERENCES users(id),
                    file_name VARCHAR(255) NOT NULL,
                    content_type VARCHAR(100) NOT NULL,
                    file_size BIGINT NOT NULL,
                    is_image BOOLEAN NOT NULL DEFAULT FALSE,
                    is_audio BOOLEAN NOT NULL DEFAULT FALSE,
                    is_video BOOLEAN NOT NULL DEFAULT FALSE,
                    duration_seconds INT,
                    data BYTEA NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS messages (
                    id BIGSERIAL PRIMARY KEY,
                    session_id BIGINT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
                    sender_id BIGINT NOT NULL REFERENCES users(id),
                    client_msg_id VARCHAR(64),
                    content TEXT NOT NULL,
                    msg_type VARCHAR(20) NOT NULL DEFAULT 'TEXT' CHECK (msg_type IN ('TEXT', 'SYSTEM', 'IMAGE', 'FILE', 'VOICE', 'VIDEO')),
                    status VARCHAR(20) NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'DELIVERED', 'READ')),
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    reply_to_msg_id BIGINT REFERENCES messages(id) ON DELETE SET NULL,
                    is_recalled BOOLEAN NOT NULL DEFAULT FALSE,
                    edited_at TIMESTAMPTZ,
                    attachment_id BIGINT REFERENCES attachments(id) ON DELETE SET NULL,
                    is_pinned BOOLEAN NOT NULL DEFAULT FALSE
                );

                CREATE TABLE IF NOT EXISTS message_reactions (
                    id BIGSERIAL PRIMARY KEY,
                    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
                    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    emoji VARCHAR(16) NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS message_hidden_for (
                    id BIGSERIAL PRIMARY KEY,
                    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
                    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    hidden_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS quick_replies (
                    id BIGSERIAL PRIMARY KEY,
                    shortcut VARCHAR(30) UNIQUE NOT NULL,
                    title VARCHAR(100) NOT NULL,
                    content TEXT NOT NULL,
                    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS notifications (
                    id BIGSERIAL PRIMARY KEY,
                    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    session_id BIGINT REFERENCES chat_sessions(id) ON DELETE CASCADE,
                    type VARCHAR(30) NOT NULL DEFAULT 'SESSION_ASSIGNED',
                    title VARCHAR(150) NOT NULL,
                    body TEXT NOT NULL,
                    is_read BOOLEAN NOT NULL DEFAULT FALSE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE TABLE IF NOT EXISTS customer_projects (
                    id BIGSERIAL PRIMARY KEY,
                    customer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    name VARCHAR(120) NOT NULL,
                    status_label VARCHAR(60) NOT NULL,
                    summary VARCHAR(255),
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                ALTER TABLE users ADD COLUMN IF NOT EXISTS department VARCHAR(20);
                ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
                ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(120);
                ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data BYTEA;
                ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_content_type VARCHAR(50);
                ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_updated_at TIMESTAMPTZ;

                ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS department VARCHAR(20);
                ALTER TABLE chat_sessions ALTER COLUMN department DROP NOT NULL;
                ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS project_name VARCHAR(120);
                ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS bot_active BOOLEAN NOT NULL DEFAULT TRUE;
                ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS queued_at TIMESTAMPTZ;
                ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS rating SMALLINT;
                ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS rating_comment TEXT;

                ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_msg_id BIGINT REFERENCES messages(id) ON DELETE SET NULL;
                ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_recalled BOOLEAN NOT NULL DEFAULT FALSE;
                ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
                ALTER TABLE attachments ADD COLUMN IF NOT EXISTS is_audio BOOLEAN NOT NULL DEFAULT FALSE;
                ALTER TABLE attachments ADD COLUMN IF NOT EXISTS is_video BOOLEAN NOT NULL DEFAULT FALSE;
                ALTER TABLE attachments ADD COLUMN IF NOT EXISTS duration_seconds INT;
                ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_id BIGINT REFERENCES attachments(id) ON DELETE SET NULL;
                ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;

                UPDATE messages SET msg_type = 'TEXT' WHERE msg_type = 'STICKER';
                ALTER TABLE messages DROP COLUMN IF EXISTS sticker_id;
                DROP TABLE IF EXISTS stickers;

                DO $$
                DECLARE
                    c_name TEXT;
                BEGIN
                    FOR c_name IN
                        SELECT conname FROM pg_constraint
                        WHERE conrelid = 'messages'::regclass
                          AND contype = 'c'
                          AND pg_get_constraintdef(oid) ILIKE '%msg_type%'
                    LOOP
                        EXECUTE format('ALTER TABLE messages DROP CONSTRAINT %I', c_name);
                    END LOOP;
                    ALTER TABLE messages
                        ADD CONSTRAINT chk_messages_msg_type CHECK (msg_type IN ('TEXT', 'SYSTEM', 'IMAGE', 'FILE', 'VOICE', 'VIDEO'));

                    FOR c_name IN
                        SELECT conname FROM pg_constraint
                        WHERE conrelid = 'users'::regclass
                          AND contype = 'c'
                          AND pg_get_constraintdef(oid) ILIKE '%department%'
                    LOOP
                        EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', c_name);
                    END LOOP;
                    ALTER TABLE users
                        ADD CONSTRAINT chk_users_department CHECK (department IS NULL OR department IN ('DEV', 'BA', 'PM', 'QA'));

                    FOR c_name IN
                        SELECT conname FROM pg_constraint
                        WHERE conrelid = 'chat_sessions'::regclass
                          AND contype = 'c'
                          AND pg_get_constraintdef(oid) ILIKE '%department%'
                    LOOP
                        EXECUTE format('ALTER TABLE chat_sessions DROP CONSTRAINT %I', c_name);
                    END LOOP;
                    ALTER TABLE chat_sessions
                        ADD CONSTRAINT chk_chat_sessions_department CHECK (department IS NULL OR department IN ('DEV', 'BA', 'PM', 'QA'));
                END $$;

                CREATE INDEX IF NOT EXISTS idx_messages_session_id ON messages(session_id, id);
                CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client_dedup
                    ON messages(session_id, sender_id, client_msg_id)
                    WHERE client_msg_id IS NOT NULL;
                CREATE UNIQUE INDEX IF NOT EXISTS idx_message_reactions_unique
                    ON message_reactions(message_id, user_id);
                CREATE UNIQUE INDEX IF NOT EXISTS idx_message_hidden_for_unique
                    ON message_hidden_for(message_id, user_id);
                CREATE INDEX IF NOT EXISTS idx_message_hidden_for_user
                    ON message_hidden_for(user_id, message_id);
                CREATE INDEX IF NOT EXISTS idx_attachments_session_id
                    ON attachments(session_id);
                CREATE INDEX IF NOT EXISTS idx_notifications_user_created
                    ON notifications(user_id, is_read, created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_customer_projects_customer_id
                    ON customer_projects(customer_id);
                CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique
                    ON users(phone)
                    WHERE phone IS NOT NULL;
                CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique
                    ON users(email)
                    WHERE email IS NOT NULL;
            ");

            // Reset trang thai online ve false moi khi server khoi dong lai
            await db.Users.ExecuteUpdateAsync(s => s.SetProperty(u => u.IsOnline, false));

            // Seed co dinh 7 nhan vien IT Outsource (1 PM, 1 BA, 3 Dev, 2 QA) + 2 khach hang mau
            var seedUsers = new List<(string Username, string FullName, string Role, string? Department, string? Phone, string? Email)>
            {
                ("pm1", "PM Hoàng Nam", UserRoles.Agent, SupportDepartments.Pm, null, null),
                ("ba1", "BA Thu Trang", UserRoles.Agent, SupportDepartments.Ba, null, null),
                ("dev1", "Dev Minh Quân", UserRoles.Agent, SupportDepartments.Dev, null, null),
                ("dev2", "Dev Gia Huy", UserRoles.Agent, SupportDepartments.Dev, null, null),
                ("dev3", "Dev Khánh Linh", UserRoles.Agent, SupportDepartments.Dev, null, null),
                ("qa1", "QA Ngọc Ánh", UserRoles.Agent, SupportDepartments.Qa, null, null),
                ("qa2", "QA Đức Anh", UserRoles.Agent, SupportDepartments.Qa, null, null),
                ("customer1", "Khách hàng Thanh Tùng", UserRoles.Customer, null, "0901234567", "thanhtung@gmail.com"),
                ("customer2", "Khách hàng Minh Anh", UserRoles.Customer, null, "0909876543", "minhanh@gmail.com")
            };

            const string defaultSeedPassword = "12345678@Khoa";
            var existingUsers = await db.Users.ToListAsync();
            var existingByUsername = existingUsers.ToDictionary(u => u.Username, StringComparer.OrdinalIgnoreCase);
            var usedPhones = new HashSet<string>(
                existingUsers.Where(u => !string.IsNullOrWhiteSpace(u.Phone)).Select(u => u.Phone!),
                StringComparer.OrdinalIgnoreCase);
            var usedEmails = new HashSet<string>(
                existingUsers.Where(u => !string.IsNullOrWhiteSpace(u.Email)).Select(u => u.Email!),
                StringComparer.OrdinalIgnoreCase);
            var addedUsers = new List<User>();
            var updatedSeedCount = 0;

            foreach (var su in seedUsers)
            {
                if (!existingByUsername.TryGetValue(su.Username, out var existingUser))
                {
                    var phoneToSet = su.Phone != null && usedPhones.Add(su.Phone) ? su.Phone : null;
                    var emailToSet = su.Email != null && usedEmails.Add(su.Email) ? su.Email : null;
                    addedUsers.Add(new User
                    {
                        Username = su.Username,
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword(defaultSeedPassword),
                        FullName = su.FullName,
                        Role = su.Role,
                        Department = su.Department,
                        Phone = phoneToSet,
                        Email = emailToSet
                    });
                }
                else
                {
                    var modified = false;
                    if (BCrypt.Net.BCrypt.Verify("123456", existingUser.PasswordHash))
                    {
                        // Tu dong nang cap mat khau mau cu (123456) len mat khau manh moi (12345678@Khoa)
                        existingUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(defaultSeedPassword);
                        modified = true;
                    }
                    // Gan SDT/Email mau cho 2 tai khoan khach demo neu chua co (tranh trung du lieu hien co)
                    if (string.IsNullOrWhiteSpace(existingUser.Phone) && su.Phone != null && usedPhones.Add(su.Phone))
                    {
                        existingUser.Phone = su.Phone;
                        modified = true;
                    }
                    if (string.IsNullOrWhiteSpace(existingUser.Email) && su.Email != null && usedEmails.Add(su.Email))
                    {
                        existingUser.Email = su.Email;
                        modified = true;
                    }
                    if (modified) updatedSeedCount++;
                }
            }

            if (addedUsers.Count > 0 || updatedSeedCount > 0)
            {
                if (addedUsers.Count > 0) db.Users.AddRange(addedUsers);
                await db.SaveChangesAsync();
                logger.LogInformation(
                    "Seeded {Added} default users and updated {Updated} existing seed users.",
                    addedUsers.Count,
                    updatedSeedCount);
            }

            // Dam bao cac tai khoan nhan vien cu (agent1/agent2) deu co bo phan mac dinh
            await db.Users
                .Where(u => u.Role == UserRoles.Agent && u.Username != AutoReplyBotService.BotUsername && u.Department == null)
                .ExecuteUpdateAsync(s => s.SetProperty(
                    u => u.Department,
                    u => u.Username == "agent2" ? SupportDepartments.Ba : SupportDepartments.Dev));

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

            await SeedDefaultQuickRepliesAsync(db, logger);
            await SeedCustomerProjectsAsync(db, logger);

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

static async Task SeedDefaultQuickRepliesAsync(AppDbContext db, ILogger logger)
{
    var defaults = new List<(string Shortcut, string Title, string Content)>
    {
        ("/chao", "Lời chào khách hàng", "Xin chào anh/chị! Em là nhân viên hỗ trợ, em có thể giúp gì cho anh/chị hôm nay ạ?"),
        ("/ktra", "Xin thông tin kiểm tra", "Anh/chị vui lòng cung cấp mã đơn hàng hoặc số điện thoại để em kiểm tra nhanh giúp mình nhé."),
        ("/anh", "Yêu cầu ảnh chụp màn hình", "Anh/chị có thể chụp ảnh màn hình lỗi và dán trực tiếp (Ctrl+V) vào khung chat để em xem chi tiết hơn ạ."),
        ("/cho", "Xin chờ trong giây lát", "Anh/chị vui lòng đợi em khoảng 1-2 phút để em kiểm tra thông tin trên hệ thống nhé."),
        ("/xong", "Xác nhận đã xử lý", "Vấn đề của anh/chị đã được xử lý xong ạ. Anh/chị vui lòng kiểm tra lại giúp em xem đã ổn chưa nhé!"),
        ("/camon", "Cảm ơn & kết thúc", "Cảm ơn anh/chị đã liên hệ hỗ trợ! Nếu cần giúp đỡ thêm, anh/chị cứ nhắn lại bất cứ lúc nào ạ.")
    };

    var existingShortcuts = await db.QuickReplies.Select(q => q.Shortcut).ToListAsync();
    var existingSet = new HashSet<string>(existingShortcuts, StringComparer.OrdinalIgnoreCase);

    var toAdd = defaults
        .Where(d => !existingSet.Contains(d.Shortcut))
        .Select(d => new QuickReply
        {
            Shortcut = d.Shortcut,
            Title = d.Title,
            Content = d.Content
        })
        .ToList();

    if (toAdd.Count > 0)
    {
        db.QuickReplies.AddRange(toAdd);
        await db.SaveChangesAsync();
        logger.LogInformation("Seeded {Count} default quick replies.", toAdd.Count);
    }
}

static async Task SeedCustomerProjectsAsync(AppDbContext db, ILogger logger)
{
    // Set cung 2 du an that cho customer1 (Live Chat Support & GreenKitchen); customer2 khong co du an nao
    var customer1 = await db.Users.FirstOrDefaultAsync(u => u.Username == "customer1");
    if (customer1 == null) return;

    var existingProjects = await db.CustomerProjects
        .Where(p => p.CustomerId == customer1.Id)
        .OrderBy(p => p.Id)
        .ToListAsync();

    const string proj1Name = "Live Chat Support";
    const string proj1Status = "Đang vận hành · Đồ án LTMMT";
    const string proj1Summary = "WebSocket thuần (.NET 8 + React + PostgreSQL 16), Round-Robin, Outbox Sync, RTT & Rate Limiting.";

    const string proj2Name = "GreenKitchen";
    const string proj2Status = "Đang bảo trì · Mobile Flutter";
    const string proj2Summary = "Ứng dụng Flutter + Firebase (Auth, Firestore, Storage) tra cứu, dịch & chia sẻ công thức nấu ăn có duyệt Admin.";

    if (existingProjects.Count == 0)
    {
        db.CustomerProjects.AddRange(
            new CustomerProject
            {
                CustomerId = customer1.Id,
                Name = proj1Name,
                StatusLabel = proj1Status,
                Summary = proj1Summary
            },
            new CustomerProject
            {
                CustomerId = customer1.Id,
                Name = proj2Name,
                StatusLabel = proj2Status,
                Summary = proj2Summary
            }
        );
        await db.SaveChangesAsync();
        logger.LogInformation("Seeded 2 fixed projects (Live Chat Support & GreenKitchen) for customer1.");
        return;
    }

    // Tu dong nang cap ten 2 du an mau cu sang ten ngan gon moi neu dang ton tai trong DB
    var legacy1 = existingProjects.FirstOrDefault(p =>
        p.Name == "Web Bán Hàng ShopX" || p.Name == "Hệ thống Live Chat Support (LTMMT)");
    var legacy2 = existingProjects.FirstOrDefault(p =>
        p.Name == "App Đặt Lịch MediCare" || p.Name == "App Công thức nấu ăn GreenKitchen");
    var changed = false;

    if (legacy1 != null)
    {
        legacy1.Name = proj1Name;
        legacy1.StatusLabel = proj1Status;
        legacy1.Summary = proj1Summary;
        changed = true;
    }
    if (legacy2 != null)
    {
        legacy2.Name = proj2Name;
        legacy2.StatusLabel = proj2Status;
        legacy2.Summary = proj2Summary;
        changed = true;
    }

    if (changed)
    {
        await db.SaveChangesAsync();
        logger.LogInformation("Upgraded customer1 sample projects to Live Chat Support & GreenKitchen.");
    }
}
