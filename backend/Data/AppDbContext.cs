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
    public DbSet<Attachment> Attachments => Set<Attachment>();
    public DbSet<MessageReaction> MessageReactions => Set<MessageReaction>();
    public DbSet<MessageHiddenFor> MessageHiddenFors => Set<MessageHiddenFor>();
    public DbSet<QuickReply> QuickReplies => Set<QuickReply>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<CustomerProject> CustomerProjects => Set<CustomerProject>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<User>(entity =>
        {
            entity.HasIndex(u => u.Username).IsUnique();
            entity.HasIndex(u => u.Phone)
                .IsUnique()
                .HasFilter("phone IS NOT NULL")
                .HasDatabaseName("idx_users_phone_unique");
            entity.HasIndex(u => u.Email)
                .IsUnique()
                .HasFilter("email IS NOT NULL")
                .HasDatabaseName("idx_users_email_unique");
            entity.ToTable(t =>
            {
                t.HasCheckConstraint("chk_users_role", "role IN ('CUSTOMER', 'AGENT')");
                t.HasCheckConstraint("chk_users_department", "department IS NULL OR department IN ('DEV', 'BA', 'PM', 'QA')");
            });
        });

        modelBuilder.Entity<ChatSession>(entity =>
        {
            entity.ToTable(t =>
            {
                t.HasCheckConstraint("chk_chat_sessions_status", "status IN ('WAITING', 'ACTIVE', 'CLOSED')");
                t.HasCheckConstraint("chk_chat_sessions_department", "department IS NULL OR department IN ('DEV', 'BA', 'PM', 'QA')");
                t.HasCheckConstraint("chk_chat_sessions_rating", "rating IS NULL OR (rating BETWEEN 1 AND 5)");
            });
            entity.HasOne(s => s.Customer)
                .WithMany()
                .HasForeignKey(s => s.CustomerId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(s => s.Agent)
                .WithMany()
                .HasForeignKey(s => s.AgentId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Attachment>(entity =>
        {
            entity.HasOne(a => a.Session)
                .WithMany()
                .HasForeignKey(a => a.SessionId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(a => a.Uploader)
                .WithMany()
                .HasForeignKey(a => a.UploaderId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Message>(entity =>
        {
            entity.ToTable(t =>
            {
                t.HasCheckConstraint("chk_messages_msg_type", "msg_type IN ('TEXT', 'SYSTEM', 'IMAGE', 'FILE', 'VOICE', 'VIDEO')");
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

            entity.HasOne(m => m.ReplyToMessage)
                .WithMany()
                .HasForeignKey(m => m.ReplyToMsgId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(m => m.Attachment)
                .WithMany()
                .HasForeignKey(m => m.AttachmentId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<MessageReaction>(entity =>
        {
            // Moi nguoi dung chi giu 1 cam xuc tren 1 tin nhan (kieu Messenger)
            entity.HasIndex(r => new { r.MessageId, r.UserId })
                .IsUnique()
                .HasDatabaseName("idx_message_reactions_unique");

            entity.HasOne(r => r.Message)
                .WithMany(m => m.Reactions)
                .HasForeignKey(r => r.MessageId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(r => r.User)
                .WithMany()
                .HasForeignKey(r => r.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<MessageHiddenFor>(entity =>
        {
            entity.HasIndex(h => new { h.MessageId, h.UserId })
                .IsUnique()
                .HasDatabaseName("idx_message_hidden_for_unique");

            entity.HasIndex(h => new { h.UserId, h.MessageId })
                .HasDatabaseName("idx_message_hidden_for_user");

            entity.HasOne(h => h.Message)
                .WithMany()
                .HasForeignKey(h => h.MessageId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(h => h.User)
                .WithMany()
                .HasForeignKey(h => h.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<QuickReply>(entity =>
        {
            entity.HasIndex(q => q.Shortcut).IsUnique();
            entity.HasOne(q => q.Creator)
                .WithMany()
                .HasForeignKey(q => q.CreatedBy)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Notification>(entity =>
        {
            entity.HasIndex(n => new { n.UserId, n.IsRead, n.CreatedAt })
                .HasDatabaseName("idx_notifications_user_created");

            entity.HasOne(n => n.User)
                .WithMany()
                .HasForeignKey(n => n.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(n => n.Session)
                .WithMany()
                .HasForeignKey(n => n.SessionId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CustomerProject>(entity =>
        {
            entity.HasIndex(p => p.CustomerId)
                .HasDatabaseName("idx_customer_projects_customer_id");

            entity.HasOne(p => p.Customer)
                .WithMany()
                .HasForeignKey(p => p.CustomerId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
