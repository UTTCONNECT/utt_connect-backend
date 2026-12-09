-- ============================================================
-- 004 — Departamentos y sus gestores
-- Requiere: 001_auth.sql, 003_seed_audit_event_types.sql
-- ============================================================

BEGIN;

CREATE TABLE departments (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name            varchar(120) NOT NULL UNIQUE,
    description     varchar(500) NOT NULL DEFAULT '',
    logo_url        text,
    contact_email   citext,
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    deleted_at      timestamptz,
    CONSTRAINT departments_name_not_blank
        CHECK (btrim(name) <> '')
);

CREATE INDEX idx_departments_active
    ON departments (is_active)
    WHERE deleted_at IS NULL;

CREATE TABLE department_managers (
    department_id   uuid NOT NULL
                        REFERENCES departments(id) ON DELETE CASCADE,
    user_id         uuid NOT NULL
                        REFERENCES users(id) ON DELETE CASCADE,
    assigned_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (department_id, user_id),
    -- Un usuario gestiona como máximo un departamento en el MVP.
    CONSTRAINT uq_department_managers_user UNIQUE (user_id)
);

CREATE INDEX idx_department_managers_department
    ON department_managers (department_id);

-- Función compartida por las tablas que exponen updated_at.
CREATE OR REPLACE FUNCTION utt_set_updated_at()
RETURNS trigger AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_departments_updated_at
BEFORE UPDATE ON departments
FOR EACH ROW
EXECUTE FUNCTION utt_set_updated_at();

COMMIT;
