-- StayNest MVP additions: D1 auth rate limits and contact/food fields.
-- Depends on 0001–0003. Do not rewrite earlier migrations.
-- Apply locally with: npm run db:migrate:local
-- Do not apply remotely from the coding agent.
--
-- Rate limiting uses D1 instead of KV so the MVP runs without a CACHE binding.
-- This is suitable for low-traffic local/early production only; revisit before
-- substantial traffic (hot-row contention on popular identities).

-- ---------------------------------------------------------------------------
-- Auth rate limits (identity hashed; no passwords or raw tokens stored)
-- ---------------------------------------------------------------------------

CREATE TABLE auth_rate_limits (
	bucket TEXT NOT NULL CHECK (
		bucket IN (
			'register',
			'login',
			'verify-email',
			'resend-verification',
			'forgot-password',
			'reset-password'
		)
	),
	-- SHA-256 hex of a safe identifier such as "ip:email" or "ip:token-prefix".
	identity_hash TEXT NOT NULL CHECK (length(identity_hash) = 64),
	window_started_at TEXT NOT NULL,
	hit_count INTEGER NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
	expires_at TEXT NOT NULL,
	CHECK (expires_at > window_started_at),
	PRIMARY KEY (bucket, identity_hash)
) STRICT;

CREATE INDEX idx_auth_rate_limits_expires_at ON auth_rate_limits (expires_at);

-- ---------------------------------------------------------------------------
-- Organization contact / profile fields
-- ---------------------------------------------------------------------------

ALTER TABLE organizations ADD COLUMN contact_email TEXT CHECK (
	contact_email IS NULL
	OR (
		contact_email = lower(contact_email)
		AND instr(contact_email, '@') > 1
		AND contact_email NOT GLOB '* *'
	)
);

ALTER TABLE organizations ADD COLUMN contact_phone TEXT CHECK (
	contact_phone IS NULL OR length(trim(contact_phone)) > 0
);

ALTER TABLE organizations ADD COLUMN address_line TEXT CHECK (
	address_line IS NULL OR length(trim(address_line)) > 0
);

ALTER TABLE organizations ADD COLUMN city TEXT CHECK (
	city IS NULL OR length(trim(city)) > 0
);

ALTER TABLE organizations ADD COLUMN region TEXT CHECK (
	region IS NULL OR length(trim(region)) > 0
);

ALTER TABLE organizations ADD COLUMN description TEXT CHECK (
	description IS NULL OR length(trim(description)) > 0
);

-- ---------------------------------------------------------------------------
-- Property: food included in rent (product default is included)
-- ---------------------------------------------------------------------------

ALTER TABLE properties ADD COLUMN food_included INTEGER NOT NULL DEFAULT 1
	CHECK (food_included IN (0, 1));

ALTER TABLE properties ADD COLUMN contact_phone TEXT CHECK (
	contact_phone IS NULL OR length(trim(contact_phone)) > 0
);
