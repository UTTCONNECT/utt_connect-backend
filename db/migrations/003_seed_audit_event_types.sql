-- ============================================================
-- 003 — Tipos de evento de auditoría de los módulos nuevos
-- Requiere: 001_auth.sql, 002_seed_permissions.sql
-- Idempotente: usa ON CONFLICT DO NOTHING.
--
-- El catálogo de 001_auth.sql solo cubre autenticación y roles
-- básicos. Los módulos de departamentos, avisos, notificaciones y
-- chat registran eventos adicionales; sin estas filas la FK de
-- audit_events.event_type_code rechazaría la escritura.
-- ============================================================

BEGIN;

INSERT INTO audit_event_types (code, description) VALUES
    ('auth.logout', 'Cierre de sesión'),
    ('user.status_updated', 'Estado de usuario actualizado'),
    ('user.deleted', 'Usuario eliminado'),
    ('role.created', 'Rol creado'),
    ('role.updated', 'Rol actualizado'),
    ('role.deleted', 'Rol eliminado'),
    ('permission.created', 'Permiso creado'),
    ('permission.updated', 'Permiso actualizado'),
    ('permission.deleted', 'Permiso eliminado'),
    ('department.created', 'Departamento creado'),
    ('department.updated', 'Departamento actualizado'),
    ('department.deleted', 'Departamento eliminado'),
    ('department.manager_assigned', 'Gestor de departamento asignado'),
    ('department.manager_removed', 'Gestor de departamento removido'),
    ('announcement.created', 'Aviso publicado'),
    ('announcement.updated', 'Aviso actualizado'),
    ('announcement.deleted', 'Aviso eliminado'),
    ('notification.sent', 'Notificación enviada a un usuario'),
    ('notification.broadcast', 'Notificación masiva enviada'),
    ('chat.conversation_started', 'Conversación de chat iniciada'),
    ('chat.message_sent', 'Mensaje de chat enviado'),
    ('chat.conversation_archived', 'Conversación de chat archivada')
ON CONFLICT (code) DO NOTHING;

COMMIT;
