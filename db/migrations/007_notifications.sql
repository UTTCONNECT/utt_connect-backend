-- ============================================================
-- 007 — Notificaciones internas y tokens de dispositivos (FCM)
-- Requiere: 001_auth.sql
-- ============================================================

BEGIN;

CREATE TABLE notifications (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL
                        REFERENCES users(id) ON DELETE CASCADE,
    type            varchar(64) NOT NULL DEFAULT 'general',
    title           varchar(160) NOT NULL,
    body            varchar(500) NOT NULL,
    data            jsonb NOT NULL DEFAULT '{}'::jsonb,
    read_at         timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT notifications_title_not_blank
        CHECK (btrim(title) <> ''),
    CONSTRAINT notifications_data_object
        CHECK (jsonb_typeof(data) = 'object')
);

CREATE INDEX idx_notifications_user_created
    ON notifications (user_id, created_at DESC);

CREATE INDEX idx_notifications_unread
    ON notifications (user_id)
    WHERE read_at IS NULL;

CREATE TABLE device_tokens (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL
                        REFERENCES users(id) ON DELETE CASCADE,
    token           text NOT NULL UNIQUE,
    platform        varchar(20) NOT NULL DEFAULT 'web',
    created_at      timestamptz NOT NULL DEFAULT now(),
    last_seen_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT device_tokens_platform
        CHECK (platform IN ('web', 'android', 'ios'))
);

CREATE INDEX idx_device_tokens_user
    ON device_tokens (user_id);

COMMIT;
