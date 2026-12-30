using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Services;

/// <summary>
/// Helper dung chung de chuyen doi Entity -> DTO cho ca REST API va WebSocket Handler
/// </summary>
public static class ChatDtoMapper
{
    public static string? BuildAvatarUrl(long userId, DateTime? avatarUpdatedAt)
    {
        if (!avatarUpdatedAt.HasValue) return null;
        var ver = new DateTimeOffset(DateTime.SpecifyKind(avatarUpdatedAt.Value, DateTimeKind.Utc)).ToUnixTimeMilliseconds();
        return $"/api/users/{userId}/avatar?v={ver}";
    }

    public static UserDto ToUserDto(User user) => new(
        user.Id,
        user.Username,
        user.FullName,
        user.Role,
        user.IsOnline,
        BuildAvatarUrl(user.Id, user.AvatarUpdatedAt),
        user.CreatedAt,
        user.Department,
        user.Phone,
        user.Email
    );

    public static AttachmentDto ToAttachmentDto(Attachment a) => new(
        a.Id,
        a.FileName,
        a.ContentType,
        a.FileSize,
        a.IsImage,
        $"/api/attachments/{a.Id}",
        a.IsAudio,
        a.DurationSeconds,
        a.IsVideo
    );

    public static ReplyPreviewDto? ToReplyPreviewDto(Message? reply)
    {
        if (reply == null) return null;

        var senderName = reply.Sender?.FullName ?? "Người dùng";
        var content = reply.IsRecalled
            ? "Tin nhắn đã được thu hồi"
            : reply.MsgType switch
            {
                MessageTypes.Image => string.IsNullOrWhiteSpace(reply.Content) ? "[Hình ảnh]" : $"[Hình ảnh] {reply.Content}",
                MessageTypes.File => string.IsNullOrWhiteSpace(reply.Content) ? "[Tệp đính kèm]" : $"[Tệp] {reply.Content}",
                MessageTypes.Voice => "[Tin nhắn thoại]",
                MessageTypes.Video => string.IsNullOrWhiteSpace(reply.Content) ? "[Video]" : $"[Video] {reply.Content}",
                _ => reply.Content
            };

        return new ReplyPreviewDto(reply.Id, senderName, content, reply.MsgType, reply.IsRecalled);
    }

    public static string? FormatLastMessagePreview(Message? m)
    {
        if (m == null) return null;
        if (m.IsRecalled) return "Tin nhắn đã được thu hồi";

        return m.MsgType switch
        {
            MessageTypes.Image => string.IsNullOrWhiteSpace(m.Content) ? "[Hình ảnh]" : $"[Hình ảnh] {m.Content}",
            MessageTypes.File => string.IsNullOrWhiteSpace(m.Content) ? "[Tệp đính kèm]" : $"[Tệp] {m.Content}",
            MessageTypes.Voice => "[Tin nhắn thoại]",
            MessageTypes.Video => string.IsNullOrWhiteSpace(m.Content) ? "[Video]" : $"[Video] {m.Content}",
            _ => m.Content
        };
    }

    public static MessageDto ToMessageDto(
        Message m,
        List<ReactionDto>? reactions = null,
        string? overrideSenderName = null,
        string? overrideSenderRole = null,
        string? overrideSenderAvatarUrl = null)
    {
        var senderName = overrideSenderName ?? m.Sender?.FullName ?? "System";
        var senderRole = overrideSenderRole ??
                         (m.Sender != null && m.Sender.Username == AutoReplyBotService.BotUsername
                             ? "BOT"
                             : (m.Sender?.Role ?? UserRoles.Customer));
        var senderAvatarUrl = senderRole == "BOT"
            ? null
            : (overrideSenderAvatarUrl ?? BuildAvatarUrl(m.SenderId, m.Sender?.AvatarUpdatedAt));

        return new MessageDto(
            m.Id,
            m.SessionId,
            m.SenderId,
            senderName,
            senderRole,
            m.ClientMsgId,
            m.IsRecalled ? string.Empty : m.Content,
            m.MsgType,
            m.Status,
            m.CreatedAt,
            ToReplyPreviewDto(m.ReplyToMessage),
            m.IsRecalled,
            m.EditedAt,
            !m.IsRecalled && m.Attachment != null ? ToAttachmentDto(m.Attachment) : null,
            reactions ?? new List<ReactionDto>(),
            !m.IsRecalled && m.IsPinned,
            senderAvatarUrl
        );
    }

    /// <summary>
    /// Tai dong bo danh sach MessageDto kem Reply, Attachment va Reactions (tranh N+1 query)
    /// </summary>
    public static async Task<List<MessageDto>> LoadMessageDtosAsync(
        AppDbContext db,
        IQueryable<Message> baseQuery)
    {
        var messages = await baseQuery
            .Include(m => m.Sender)
            .Include(m => m.ReplyToMessage)
                .ThenInclude(r => r!.Sender)
            .Include(m => m.Attachment)
            .AsNoTracking()
            .ToListAsync();

        if (messages.Count == 0)
        {
            return new List<MessageDto>();
        }

        var msgIds = messages.Select(m => m.Id).ToList();
        var reactionLookup = await LoadReactionLookupAsync(db, msgIds);

        return messages
            .Select(m => ToMessageDto(
                m,
                reactionLookup.TryGetValue(m.Id, out var list) ? list : new List<ReactionDto>()))
            .ToList();
    }

    public static async Task<Dictionary<long, List<ReactionDto>>> LoadReactionLookupAsync(
        AppDbContext db,
        List<long> messageIds)
    {
        if (messageIds.Count == 0)
        {
            return new Dictionary<long, List<ReactionDto>>();
        }

        var rows = await db.MessageReactions
            .Include(r => r.User)
            .Where(r => messageIds.Contains(r.MessageId))
            .OrderBy(r => r.CreatedAt)
            .AsNoTracking()
            .ToListAsync();

        return rows
            .GroupBy(r => r.MessageId)
            .ToDictionary(
                g => g.Key,
                g => g.Select(r => new ReactionDto(
                    r.Emoji,
                    r.UserId,
                    r.User?.FullName ?? "Người dùng")).ToList());
    }
}
