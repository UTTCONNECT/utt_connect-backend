-- ============================================================
-- 005 — Avisos institucionales
-- Requiere: 004_departments.sql
-- ============================================================

BEGIN;

CREATE TABLE announcements (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id   uuid NOT NULL
                        REFERENCES departments(id) ON DELETE RESTRICT,
    author_user_id  uuid NOT NULL
                        REFERENCES users(id) ON DELETE RESTRICT,
    title           varchar(200) NOT NULL,
    body            text NOT NULL,
    attachments     jsonb NOT NULL DEFAULT '[]'::jsonb,
    published_at    timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    deleted_at      timestamptz,
    CONSTRAINT announcements_title_not_blank
        CHECK (btrim(title) <> ''),
    CONSTRAINT announcements_body_not_blank
        CHECK (btrim(body) <> ''),
    CONSTRAINT announcements_attachments_array
        CHECK (jsonb_typeof(attachments) = 'array')
);

CREATE INDEX idx_announcements_department_published
    ON announcements (department_id, published_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_announcements_published
    ON announcements (published_at DESC)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_announcements_updated_at
BEFORE UPDATE ON announcements
FOR EACH ROW
EXECUTE FUNCTION utt_set_updated_at();

COMMIT;
