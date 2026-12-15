-- Script khoi tao co so du lieu PostgreSQL cho he thong Live Chat Support (LTMMT)
-- Dam bao an toan khi chay lai nhieu lan (Idempotent)

CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('CUSTOMER', 'AGENT')),
    department VARCHAR(20) CHECK (department IS NULL OR department IN ('DEV', 'BA', 'PM')),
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
    department VARCHAR(20) NOT NULL DEFAULT 'DEV' CHECK (department IN ('DEV', 'BA', 'PM')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    rating SMALLINT CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
    rating_comment TEXT
);

-- Bang luu tep dinh kem & hinh anh trong phien chat (BYTEA <= 5MB)
CREATE TABLE IF NOT EXISTS attachments (
    id BIGSERIAL PRIMARY KEY,
    session_id BIGINT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    uploader_id BIGINT NOT NULL REFERENCES users(id),
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL,
    is_image BOOLEAN NOT NULL DEFAULT FALSE,
    is_audio BOOLEAN NOT NULL DEFAULT FALSE,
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
    msg_type VARCHAR(20) NOT NULL DEFAULT 'TEXT' CHECK (msg_type IN ('TEXT', 'SYSTEM', 'IMAGE', 'FILE', 'VOICE')),
    status VARCHAR(20) NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'DELIVERED', 'READ')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reply_to_msg_id BIGINT REFERENCES messages(id) ON DELETE SET NULL,
    is_recalled BOOLEAN NOT NULL DEFAULT FALSE,
    edited_at TIMESTAMPTZ,
    attachment_id BIGINT REFERENCES attachments(id) ON DELETE SET NULL,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE
);

-- Bang luu cam xuc tren tin nhan (moi nguoi dung 1 cam xuc / tin nhan)
CREATE TABLE IF NOT EXISTS message_reactions (
    id BIGSERIAL PRIMARY KEY,
    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji VARCHAR(16) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bang luu cau tra loi mau cho Nhan vien (go nhanh bang phim tat '/')
CREATE TABLE IF NOT EXISTS quick_replies (
    id BIGSERIAL PRIMARY KEY,
    shortcut VARCHAR(30) UNIQUE NOT NULL,
    title VARCHAR(100) NOT NULL,
    content TEXT NOT NULL,
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Nang cap an toan cho Database da ton tai tu phien ban truoc
ALTER TABLE users ADD COLUMN IF NOT EXISTS department VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data BYTEA;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_content_type VARCHAR(50);
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_updated_at TIMESTAMPTZ;

ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS department VARCHAR(20) NOT NULL DEFAULT 'DEV';
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS rating SMALLINT;
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS rating_comment TEXT;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_msg_id BIGINT REFERENCES messages(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_recalled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS is_audio BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS duration_seconds INT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_id BIGINT REFERENCES attachments(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;

-- Don dep neu truoc do da tung tao bang stickers
UPDATE messages SET msg_type = 'TEXT' WHERE msg_type = 'STICKER';
ALTER TABLE messages DROP COLUMN IF EXISTS sticker_id;
DROP TABLE IF EXISTS stickers;

-- Cap nhat CHECK constraint cho msg_type de ho tro IMAGE, FILE, VOICE ma khong mat du lieu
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
        ADD CONSTRAINT chk_messages_msg_type CHECK (msg_type IN ('TEXT', 'SYSTEM', 'IMAGE', 'FILE', 'VOICE'));
END $$;

-- Index ho tro truy van lich su va dong bo tin nhan bi lo (id > lastServerMsgId)
CREATE INDEX IF NOT EXISTS idx_messages_session_id ON messages(session_id, id);

-- Index duy nhat chong trung lap tin nhan khi client gui lai tu Outbox luc mang chap chon
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client_dedup
    ON messages(session_id, sender_id, client_msg_id)
    WHERE client_msg_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_message_reactions_unique
    ON message_reactions(message_id, user_id);

CREATE INDEX IF NOT EXISTS idx_attachments_session_id
    ON attachments(session_id);
