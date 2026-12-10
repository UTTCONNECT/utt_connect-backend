-- ============================================================
-- 006 — Chat (conversaciones, miembros y mensajes)
-- Requiere: 004_departments.sql
-- ============================================================

BEGIN;

CREATE TABLE chat_conversations (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    type            varchar(20) NOT NULL DEFAULT 'department',
    department_id   uuid
                        REFERENCES departments(id) ON DELETE SET NULL,
    title           varchar(160),
    created_by      uuid NOT NULL
                        REFERENCES users(id) ON DELETE RESTRICT,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    archived_at     timestamptz,
    CONSTRAINT chat_conversations_type
        CHECK (type IN ('department', 'direct')),
    CONSTRAINT chat_conversations_department_required
        CHECK (type <> 'department' OR department_id IS NOT NULL)
);

CREATE INDEX idx_chat_conversations_department
    ON chat_conversations (department_id)
    WHERE archived_at IS NULL;

CREATE INDEX idx_chat_conversations_updated
    ON chat_conversations (updated_at DESC)
    WHERE archived_at IS NULL;

CREATE TABLE chat_conversation_members (
    conversation_id uuid NOT NULL
                        REFERENCES chat_conversations(id) ON DELETE CASCADE,
    user_id         uuid NOT NULL
                        REFERENCES users(id) ON DELETE CASCADE,
    joined_at       timestamptz NOT NULL DEFAULT now(),
    last_read_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX idx_chat_conversation_members_user
    ON chat_conversation_members (user_id);

CREATE TABLE chat_messages (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL
                        REFERENCES chat_conversations(id) ON DELETE CASCADE,
    sender_user_id  uuid NOT NULL
                        REFERENCES users(id) ON DELETE RESTRICT,
    body            text NOT NULL,
    attachments     jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at      timestamptz NOT NULL DEFAULT now(),
    edited_at       timestamptz,
    deleted_at      timestamptz,
    CONSTRAINT chat_messages_body_not_blank
        CHECK (btrim(body) <> ''),
    CONSTRAINT chat_messages_attachments_array
        CHECK (jsonb_typeof(attachments) = 'array')
);

CREATE INDEX idx_chat_messages_conversation
    ON chat_messages (conversation_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_chat_conversations_updated_at
BEFORE UPDATE ON chat_conversations
FOR EACH ROW
EXECUTE FUNCTION utt_set_updated_at();

COMMIT;
