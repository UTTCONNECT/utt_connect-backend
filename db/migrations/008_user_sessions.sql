-- ============================================================
-- 008 — Sesiones de usuario (límite de sesiones concurrentes)
-- Requiere: 001_auth.sql
--
-- ADR-001: el usuario puede mantener como máximo dos sesiones
-- activas. Un tercer inicio de sesión se rechaza (no se expulsa
-- la sesión más antigua).
-- ============================================================

BEGIN;

CREATE TABLE user_sessions (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL
                        REFERENCES users(id) ON DELETE CASCADE,
    -- Identificador único del JWT emitido para esta sesión.
    jti             uuid NOT NULL UNIQUE,
    source_ip       inet,
    user_agent      text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    last_seen_at    timestamptz NOT NULL DEFAULT now(),
    expires_at      timestamptz NOT NULL,
    revoked_at      timestamptz,
    revoked_reason  varchar(64),
    CONSTRAINT user_sessions_expires_after_creation
        CHECK (expires_at > created_at)
);

-- Conteo de sesiones activas por usuario (logout, expiración o rechazo).
CREATE INDEX idx_user_sessions_active
    ON user_sessions (user_id)
    WHERE revoked_at IS NULL;

CREATE INDEX idx_user_sessions_user_created
    ON user_sessions (user_id, created_at DESC);

COMMIT;
