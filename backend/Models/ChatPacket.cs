using System.Text.Json;

namespace LiveChat.Api.Models;

/// <summary>
/// Goi tin ung dung (Application Protocol Packet) truyen qua WebSocket thuan.
/// Tuong duong mo hinh tuan tu hoa doi tuong trong giao trinh LTM.
/// </summary>
public class ChatPacket
{
    public string Type { get; set; } = string.Empty;
    public long? SessionId { get; set; }
    public long? SenderId { get; set; }
    public string? SenderName { get; set; }
    public string? ClientMsgId { get; set; }
    public long? ServerMsgId { get; set; }
    public DateTime Timestamp { get; set; } = DateTime.UtcNow;
    public JsonElement? Payload { get; set; }
}

public static class PacketTypes
{
    public const string Ping = "PING";
    public const string Pong = "PONG";
    public const string ChatMsg = "CHAT_MSG";
    public const string MsgAck = "MSG_ACK";
    public const string SyncRequest = "SYNC_REQUEST";
    public const string SyncResponse = "SYNC_RESPONSE";
    public const string SessionCreated = "SESSION_CREATED";
    public const string SessionAccepted = "SESSION_ACCEPTED";
    public const string SessionAssigned = "SESSION_ASSIGNED";
    public const string SessionUpdated = "SESSION_UPDATED";
    public const string SessionClosed = "SESSION_CLOSED";
    public const string SessionDeleted = "SESSION_DELETED";
    public const string SessionTransferred = "SESSION_TRANSFERRED";
    public const string QueueUpdated = "QUEUE_UPDATED";
    public const string NotificationNew = "NOTIFICATION_NEW";
    public const string PresenceUpdate = "PRESENCE_UPDATE";
    public const string Typing = "TYPING";
    public const string MsgRead = "MSG_READ";
    public const string MsgStatusUpdate = "MSG_STATUS_UPDATE";
    public const string MsgRecall = "MSG_RECALL";
    public const string MsgEdit = "MSG_EDIT";
    public const string MsgReaction = "MSG_REACTION";
    public const string MsgPin = "MSG_PIN";
    public const string SessionRated = "SESSION_RATED";
    public const string ProfileUpdated = "PROFILE_UPDATED";
    public const string Error = "ERROR";
}
