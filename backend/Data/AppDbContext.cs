using LiveChat.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Data;

/// <summary>
/// DbContext anh xa truc tiep toi schema PostgreSQL trong database/init.sql
/// </summary>
public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<ChatSession> ChatSessions => Set<ChatSession>();
    public DbSet<Message> Messages => Set<Message>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<User>(entity =>
        {
            entity.HasIndex(u => u.Username).IsUnique();
            entity.ToTable(t => t.HasCheckConstraint("chk_users_role", "role IN ('CUSTOMER', 'AGENT')"));
        });

        modelBuilder.Entity<ChatSession>(entity =>
        {
            entity.ToTable(t => t.HasCheckConstraint("chk_chat_sessions_status", "status IN ('WAITING', 'ACTIVE', 'CLOSED')"));
            entity.HasOne(s => s.Customer)
                .WithMany()
                .HasForeignKey(s => s.CustomerId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(s => s.Agent)
                .WithMany()
                .HasForeignKey(s => s.AgentId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Message>(entity =>
        {
            entity.ToTable(t =>
            {
                t.HasCheckConstraint("chk_messages_msg_type", "msg_type IN ('TEXT', 'SYSTEM')");
                t.HasCheckConstraint("chk_messages_status", "status IN ('SENT', 'DELIVERED', 'READ')");
            });

            entity.HasIndex(m => new { m.SessionId, m.Id })
                .HasDatabaseName("idx_messages_session_id");

            entity.HasIndex(m => new { m.SessionId, m.SenderId, m.ClientMsgId })
                .IsUnique()
                .HasFilter("client_msg_id IS NOT NULL")
                .HasDatabaseName("idx_messages_client_dedup");

            entity.HasOne(m => m.Session)
                .WithMany()
                .HasForeignKey(m => m.SessionId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(m => m.Sender)
                .WithMany()
                .HasForeignKey(m => m.SenderId)
                .OnDelete(DeleteBehavior.Restrict);
        });
    }
}
