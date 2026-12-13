ALTER TYPE "admin_audit_action"
ADD VALUE IF NOT EXISTS 'USER_SECURITY_BLOCKED';

ALTER TYPE "admin_audit_action"
ADD VALUE IF NOT EXISTS 'USER_SESSIONS_REVOKED';

ALTER TYPE "security_event_type"
ADD VALUE IF NOT EXISTS 'admin_sessions_revoked';

ALTER TYPE "security_event_type"
ADD VALUE IF NOT EXISTS 'security_events_deleted';
