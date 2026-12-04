-- StayNest password reset tokens and organization file metadata.
-- Depends on migrations/0001_initial_schema.sql and
-- migrations/0002_authentication_and_resident_onboarding.sql.
-- Compatible with Cloudflare D1 (SQLite).
--
-- Password-reset secrets are stored as SHA-256 hex hashes only (64 chars).
-- File bytes live in private R2; this table stores metadata and access control keys.
-- Apply locally with: npm run db:migrate:local
-- Do not apply remotely from the coding agent.

-- ---------------------------------------------------------------------------
-- Password reset tokens (hash only)
-- ---------------------------------------------------------------------------

CREATE TABLE password_reset_tokens (
	id TEXT PRIMARY KEY CHECK (
		length(id) = 36
		AND substr(id, 9, 1) = '-'
		AND substr(id, 14, 1) = '-'
		AND substr(id, 19, 1) = '-'
		AND substr(id, 24, 1) = '-'
	),
	user_id TEXT NOT NULL,
	token_hash TEXT NOT NULL CHECK (length(token_hash) = 64),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	expires_at TEXT NOT NULL,
	used_at TEXT,
	CHECK (expires_at > created_at),
	CHECK (used_at IS NULL OR used_at >= created_at),
	FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
) STRICT;

CREATE UNIQUE INDEX idx_password_reset_tokens_token_hash
ON password_reset_tokens (token_hash);

CREATE INDEX idx_password_reset_tokens_user_id
ON password_reset_tokens (user_id);

-- At most one unused password-reset token per user.
CREATE UNIQUE INDEX idx_password_reset_tokens_one_open
ON password_reset_tokens (user_id)
WHERE used_at IS NULL;

-- ---------------------------------------------------------------------------
-- Organization file metadata (R2 object references)
-- ---------------------------------------------------------------------------

CREATE TABLE organization_files (
	id TEXT PRIMARY KEY CHECK (
		length(id) = 36
		AND substr(id, 9, 1) = '-'
		AND substr(id, 14, 1) = '-'
		AND substr(id, 19, 1) = '-'
		AND substr(id, 24, 1) = '-'
	),
	organization_id TEXT NOT NULL,
	uploaded_by_user_id TEXT NOT NULL,
	category TEXT NOT NULL CHECK (
		category IN ('organization_logo', 'property_image', 'resident_document', 'other')
	),
	property_id TEXT,
	resident_profile_id TEXT,
	-- Worker-generated R2 object key. Never treat a client-supplied key as authorization.
	object_key TEXT NOT NULL CHECK (
		length(trim(object_key)) > 0
		AND length(object_key) <= 512
		AND object_key NOT GLOB '* *'
	),
	original_filename TEXT NOT NULL CHECK (
		length(trim(original_filename)) > 0
		AND length(original_filename) <= 255
	),
	content_type TEXT NOT NULL CHECK (
		length(trim(content_type)) > 0
		AND length(content_type) <= 128
	),
	size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	deleted_at TEXT,
	CHECK (
		(
			category = 'organization_logo'
			AND property_id IS NULL
			AND resident_profile_id IS NULL
		)
		OR (
			category = 'property_image'
			AND property_id IS NOT NULL
			AND resident_profile_id IS NULL
		)
		OR (
			category = 'resident_document'
			AND property_id IS NULL
			AND resident_profile_id IS NOT NULL
		)
		OR (
			category = 'other'
		)
	),
	CHECK (deleted_at IS NULL OR deleted_at >= created_at),
	UNIQUE (organization_id, id),
	UNIQUE (organization_id, object_key),
	FOREIGN KEY (organization_id) REFERENCES organizations (id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, uploaded_by_user_id)
		REFERENCES organization_memberships (organization_id, user_id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, property_id)
		REFERENCES properties (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, resident_profile_id)
		REFERENCES resident_profiles (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE
) STRICT;

CREATE INDEX idx_organization_files_org_category
ON organization_files (organization_id, category, created_at);

CREATE INDEX idx_organization_files_property
ON organization_files (organization_id, property_id)
WHERE property_id IS NOT NULL;

CREATE INDEX idx_organization_files_resident_profile
ON organization_files (organization_id, resident_profile_id)
WHERE resident_profile_id IS NOT NULL;

CREATE INDEX idx_organization_files_active
ON organization_files (organization_id, created_at)
WHERE deleted_at IS NULL;

CREATE TRIGGER organization_files_set_updated_at
AFTER UPDATE ON organization_files
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
	UPDATE organization_files
	SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = NEW.id;
END;
