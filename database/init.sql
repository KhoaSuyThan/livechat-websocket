-- Script khoi tao co so du lieu PostgreSQL cho he thong Live Chat Support (LTMMT)
-- Dam bao an toan khi chay lai nhieu lan (Idempotent)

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

-- Index ho tro truy van lich su va dong bo tin nhan bi lo (id > lastServerMsgId)
CREATE INDEX IF NOT EXISTS idx_messages_session_id ON messages(session_id, id);

-- Index duy nhat chong trung lap tin nhan khi client gui lai tu Outbox luc mang chap chon
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client_dedup
    ON messages(session_id, sender_id, client_msg_id)
    WHERE client_msg_id IS NOT NULL;
