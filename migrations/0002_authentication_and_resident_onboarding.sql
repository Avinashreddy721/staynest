-- StayNest authentication and resident onboarding schema.
-- Depends on migrations/0001_initial_schema.sql. Do not rewrite 0001.
-- Compatible with Cloudflare D1 (SQLite).
--
-- UUID primary keys use length/substr checks (D1 rejects long hex GLOB patterns).
-- Token and session secrets are stored as SHA-256 hex hashes only (64 chars).
-- Apply locally with: npm run db:migrate:local
-- Do not apply remotely from the coding agent.

-- ---------------------------------------------------------------------------
-- Existing table change: email verification marker on global users
-- ---------------------------------------------------------------------------

ALTER TABLE users ADD COLUMN email_verified_at TEXT;

-- Required so later tables can use composite FKs to beds (organization_id, id).
-- Migration 0001 already has this pattern on properties and rooms, but not beds.
CREATE UNIQUE INDEX uq_beds_organization_id ON beds (organization_id, id);

-- ---------------------------------------------------------------------------
-- Password credentials (separate from global identity)
-- ---------------------------------------------------------------------------

CREATE TABLE user_credentials (
	user_id TEXT PRIMARY KEY CHECK (
		length(user_id) = 36
		AND substr(user_id, 9, 1) = '-'
		AND substr(user_id, 14, 1) = '-'
		AND substr(user_id, 19, 1) = '-'
		AND substr(user_id, 24, 1) = '-'
	),
	password_hash TEXT NOT NULL CHECK (length(password_hash) > 0),
	password_algorithm TEXT NOT NULL CHECK (length(trim(password_algorithm)) > 0),
	password_changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
) STRICT;

-- ---------------------------------------------------------------------------
-- Server-side sessions
-- ---------------------------------------------------------------------------

CREATE TABLE sessions (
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
	last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	revoked_at TEXT,
	CHECK (expires_at > created_at),
	CHECK (revoked_at IS NULL OR revoked_at >= created_at),
	FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
) STRICT;

CREATE UNIQUE INDEX idx_sessions_token_hash ON sessions (token_hash);

CREATE INDEX idx_sessions_user_id ON sessions (user_id);

CREATE INDEX idx_sessions_expires_at ON sessions (expires_at);

CREATE INDEX idx_sessions_user_active
ON sessions (user_id, expires_at)
WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------------
-- Email verification tokens (hash only)
-- ---------------------------------------------------------------------------

CREATE TABLE email_verification_tokens (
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

CREATE UNIQUE INDEX idx_email_verification_tokens_token_hash
ON email_verification_tokens (token_hash);

CREATE INDEX idx_email_verification_tokens_user_id
ON email_verification_tokens (user_id);

-- At most one unused verification token per user.
CREATE UNIQUE INDEX idx_email_verification_tokens_one_open
ON email_verification_tokens (user_id)
WHERE used_at IS NULL;

-- ---------------------------------------------------------------------------
-- Public resident applications
-- ---------------------------------------------------------------------------

CREATE TABLE resident_applications (
	id TEXT PRIMARY KEY CHECK (
		length(id) = 36
		AND substr(id, 9, 1) = '-'
		AND substr(id, 14, 1) = '-'
		AND substr(id, 19, 1) = '-'
		AND substr(id, 24, 1) = '-'
	),
	organization_id TEXT NOT NULL,
	user_id TEXT NOT NULL,
	requested_property_id TEXT,
	status TEXT NOT NULL DEFAULT 'pending' CHECK (
		status IN ('pending', 'approved', 'rejected', 'withdrawn')
	),
	submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	reviewed_by_user_id TEXT,
	reviewed_at TEXT,
	rejection_reason TEXT CHECK (
		rejection_reason IS NULL OR length(trim(rejection_reason)) > 0
	),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	CHECK (
		(status = 'pending' AND reviewed_by_user_id IS NULL AND reviewed_at IS NULL)
		OR (
			status IN ('approved', 'rejected')
			AND reviewed_by_user_id IS NOT NULL
			AND reviewed_at IS NOT NULL
		)
		OR (
			status = 'withdrawn'
			AND reviewed_at IS NOT NULL
		)
	),
	CHECK (
		rejection_reason IS NULL OR status = 'rejected'
	),
	UNIQUE (organization_id, id),
	FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, requested_property_id)
		REFERENCES properties (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, reviewed_by_user_id)
		REFERENCES organization_memberships (organization_id, user_id)
		ON DELETE RESTRICT ON UPDATE CASCADE
) STRICT;

-- One pending application per user per organization. History rows may repeat.
CREATE UNIQUE INDEX idx_resident_applications_one_pending
ON resident_applications (organization_id, user_id)
WHERE status = 'pending';

CREATE INDEX idx_resident_applications_org_status
ON resident_applications (organization_id, status, submitted_at);

CREATE INDEX idx_resident_applications_user_id
ON resident_applications (user_id);

-- ---------------------------------------------------------------------------
-- Organization-scoped resident profiles (created on approval)
-- ---------------------------------------------------------------------------

CREATE TABLE resident_profiles (
	id TEXT PRIMARY KEY CHECK (
		length(id) = 36
		AND substr(id, 9, 1) = '-'
		AND substr(id, 14, 1) = '-'
		AND substr(id, 19, 1) = '-'
		AND substr(id, 24, 1) = '-'
	),
	organization_id TEXT NOT NULL,
	user_id TEXT NOT NULL,
	phone TEXT CHECK (phone IS NULL OR length(trim(phone)) > 0),
	emergency_contact_name TEXT CHECK (
		emergency_contact_name IS NULL OR length(trim(emergency_contact_name)) > 0
	),
	emergency_contact_phone TEXT CHECK (
		emergency_contact_phone IS NULL OR length(trim(emergency_contact_phone)) > 0
	),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	UNIQUE (organization_id, id),
	UNIQUE (organization_id, user_id),
	FOREIGN KEY (organization_id, user_id)
		REFERENCES organization_memberships (organization_id, user_id)
		ON DELETE RESTRICT ON UPDATE CASCADE
) STRICT;

CREATE INDEX idx_resident_profiles_user_id ON resident_profiles (user_id);

-- ---------------------------------------------------------------------------
-- Accommodation stays (assigned after approval)
-- ---------------------------------------------------------------------------

CREATE TABLE stays (
	id TEXT PRIMARY KEY CHECK (
		length(id) = 36
		AND substr(id, 9, 1) = '-'
		AND substr(id, 14, 1) = '-'
		AND substr(id, 19, 1) = '-'
		AND substr(id, 24, 1) = '-'
	),
	organization_id TEXT NOT NULL,
	resident_profile_id TEXT NOT NULL,
	property_id TEXT NOT NULL,
	room_id TEXT NOT NULL,
	bed_id TEXT NOT NULL,
	start_date TEXT NOT NULL CHECK (length(start_date) = 10),
	end_date TEXT CHECK (end_date IS NULL OR length(end_date) = 10),
	status TEXT NOT NULL DEFAULT 'planned' CHECK (
		status IN ('planned', 'active', 'completed', 'cancelled')
	),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	CHECK (end_date IS NULL OR end_date >= start_date),
	CHECK (
		(status IN ('planned', 'active') AND end_date IS NULL)
		OR (status = 'completed' AND end_date IS NOT NULL)
		OR (status = 'cancelled')
	),
	UNIQUE (organization_id, id),
	FOREIGN KEY (organization_id, resident_profile_id)
		REFERENCES resident_profiles (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, property_id)
		REFERENCES properties (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, room_id)
		REFERENCES rooms (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, bed_id)
		REFERENCES beds (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE
) STRICT;

-- At most one active stay per bed (assignment source of truth).
CREATE UNIQUE INDEX idx_stays_one_active_bed
ON stays (bed_id)
WHERE status = 'active';

-- At most one active stay per resident profile.
CREATE UNIQUE INDEX idx_stays_one_active_resident
ON stays (resident_profile_id)
WHERE status = 'active';

CREATE INDEX idx_stays_org_status
ON stays (organization_id, status, start_date);

CREATE INDEX idx_stays_property_status
ON stays (organization_id, property_id, status);

CREATE INDEX idx_stays_room_id ON stays (room_id);

-- Room must belong to the stay's property (same organization).
CREATE TRIGGER stays_room_matches_property_on_insert
BEFORE INSERT ON stays
FOR EACH ROW
WHEN NOT EXISTS (
	SELECT 1
	FROM rooms
	WHERE rooms.organization_id = NEW.organization_id
		AND rooms.id = NEW.room_id
		AND rooms.property_id = NEW.property_id
)
BEGIN
	SELECT RAISE(ABORT, 'stay room must belong to the selected property');
END;

CREATE TRIGGER stays_room_matches_property_on_update
BEFORE UPDATE OF organization_id, property_id, room_id ON stays
FOR EACH ROW
WHEN NOT EXISTS (
	SELECT 1
	FROM rooms
	WHERE rooms.organization_id = NEW.organization_id
		AND rooms.id = NEW.room_id
		AND rooms.property_id = NEW.property_id
)
BEGIN
	SELECT RAISE(ABORT, 'stay room must belong to the selected property');
END;

-- Bed must belong to the stay's room (same organization).
CREATE TRIGGER stays_bed_matches_room_on_insert
BEFORE INSERT ON stays
FOR EACH ROW
WHEN NOT EXISTS (
	SELECT 1
	FROM beds
	WHERE beds.organization_id = NEW.organization_id
		AND beds.id = NEW.bed_id
		AND beds.room_id = NEW.room_id
)
BEGIN
	SELECT RAISE(ABORT, 'stay bed must belong to the selected room');
END;

CREATE TRIGGER stays_bed_matches_room_on_update
BEFORE UPDATE OF organization_id, room_id, bed_id ON stays
FOR EACH ROW
WHEN NOT EXISTS (
	SELECT 1
	FROM beds
	WHERE beds.organization_id = NEW.organization_id
		AND beds.id = NEW.bed_id
		AND beds.room_id = NEW.room_id
)
BEGIN
	SELECT RAISE(ABORT, 'stay bed must belong to the selected room');
END;

-- ---------------------------------------------------------------------------
-- updated_at triggers (same pattern as migration 0001)
-- ---------------------------------------------------------------------------

CREATE TRIGGER user_credentials_set_updated_at
AFTER UPDATE ON user_credentials
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
	UPDATE user_credentials
	SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE user_id = NEW.user_id;
END;

CREATE TRIGGER resident_applications_set_updated_at
AFTER UPDATE ON resident_applications
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
	UPDATE resident_applications
	SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = NEW.id;
END;

CREATE TRIGGER resident_profiles_set_updated_at
AFTER UPDATE ON resident_profiles
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
	UPDATE resident_profiles
	SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = NEW.id;
END;

CREATE TRIGGER stays_set_updated_at
AFTER UPDATE ON stays
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
	UPDATE stays
	SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = NEW.id;
END;
