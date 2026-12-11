-- StayNest multi-hostel SaaS additions: subscription plans, richer applications,
-- room pricing, and a payments ledger.
-- Depends on 0001-0004. Do not rewrite earlier migrations.
-- Apply locally with: npm run db:migrate:local
-- Do not apply remotely from the coding agent.

-- ---------------------------------------------------------------------------
-- Subscription plans (seed data below is a starting point, edit as needed)
-- ---------------------------------------------------------------------------

CREATE TABLE subscription_plans (
	id TEXT PRIMARY KEY CHECK (
		length(id) BETWEEN 2 AND 32
		AND id = lower(id)
		AND id NOT GLOB '*[^a-z0-9_-]*'
	),
	name TEXT NOT NULL CHECK (length(trim(name)) > 0),
	description TEXT CHECK (description IS NULL OR length(trim(description)) > 0),
	max_properties INTEGER NOT NULL CHECK (max_properties > 0),
	max_beds INTEGER NOT NULL CHECK (max_beds > 0),
	-- Price per billing period in minor currency units (paise for INR).
	price_minor INTEGER NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
	currency TEXT NOT NULL DEFAULT 'INR' CHECK (length(currency) = 3 AND currency = upper(currency)),
	trial_days INTEGER NOT NULL DEFAULT 0 CHECK (trial_days >= 0),
	-- Only public plans are listed on the landing page.
	is_public INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0, 1)),
	sort_order INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

INSERT INTO subscription_plans
	(id, name, description, max_properties, max_beds, price_minor, trial_days, is_public, sort_order)
VALUES
	('trial', 'Free trial', 'Try StayNest with one hostel before choosing a plan.', 1, 20, 0, 14, 0, 0),
	('starter', 'Starter', 'For a single hostel or PG getting organised.', 2, 100, 99900, 0, 1, 1),
	('growth', 'Growth', 'For owners running several hostels.', 10, 500, 299900, 0, 1, 2),
	('scale', 'Scale', 'For hostel chains with large bed counts.', 50, 5000, 799900, 0, 1, 3);

-- ---------------------------------------------------------------------------
-- Organization subscriptions (one current subscription per organization)
-- ---------------------------------------------------------------------------

CREATE TABLE organization_subscriptions (
	organization_id TEXT PRIMARY KEY,
	plan_id TEXT NOT NULL,
	status TEXT NOT NULL CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled')),
	trial_ends_at TEXT,
	current_period_start TEXT,
	current_period_end TEXT,
	billing_note TEXT CHECK (billing_note IS NULL OR length(trim(billing_note)) > 0),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	CHECK (status <> 'trialing' OR trial_ends_at IS NOT NULL),
	FOREIGN KEY (organization_id) REFERENCES organizations (id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (plan_id) REFERENCES subscription_plans (id)
		ON DELETE RESTRICT ON UPDATE CASCADE
) STRICT;

CREATE INDEX idx_organization_subscriptions_plan
ON organization_subscriptions (plan_id);

-- Organizations that existed before billing are grandfathered on the largest plan.
INSERT INTO organization_subscriptions (organization_id, plan_id, status)
SELECT id, 'scale', 'active' FROM organizations;

CREATE TRIGGER subscription_plans_set_updated_at
AFTER UPDATE ON subscription_plans
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
	UPDATE subscription_plans
	SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = NEW.id;
END;

CREATE TRIGGER organization_subscriptions_set_updated_at
AFTER UPDATE ON organization_subscriptions
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
	UPDATE organization_subscriptions
	SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE organization_id = NEW.organization_id;
END;

-- ---------------------------------------------------------------------------
-- Richer resident applications
-- ---------------------------------------------------------------------------

ALTER TABLE resident_applications ADD COLUMN phone TEXT CHECK (
	phone IS NULL OR length(trim(phone)) BETWEEN 5 AND 20
);

ALTER TABLE resident_applications ADD COLUMN desired_move_in_date TEXT CHECK (
	desired_move_in_date IS NULL OR length(desired_move_in_date) = 10
);

-- Number of people sharing a room the applicant prefers (1 = single room).
ALTER TABLE resident_applications ADD COLUMN preferred_sharing INTEGER CHECK (
	preferred_sharing IS NULL OR preferred_sharing BETWEEN 1 AND 6
);

ALTER TABLE resident_applications ADD COLUMN occupation TEXT CHECK (
	occupation IS NULL OR length(trim(occupation)) BETWEEN 1 AND 120
);

ALTER TABLE resident_applications ADD COLUMN emergency_contact_name TEXT CHECK (
	emergency_contact_name IS NULL OR length(trim(emergency_contact_name)) BETWEEN 1 AND 120
);

ALTER TABLE resident_applications ADD COLUMN emergency_contact_phone TEXT CHECK (
	emergency_contact_phone IS NULL OR length(trim(emergency_contact_phone)) BETWEEN 5 AND 20
);

ALTER TABLE resident_applications ADD COLUMN notes TEXT CHECK (
	notes IS NULL OR length(notes) <= 1000
);

-- ---------------------------------------------------------------------------
-- Room pricing (minor currency units). Nullable: unpriced rooms are skipped
-- when generating charges.
-- ---------------------------------------------------------------------------

ALTER TABLE rooms ADD COLUMN monthly_rent_minor INTEGER CHECK (
	monthly_rent_minor IS NULL OR (monthly_rent_minor > 0 AND monthly_rent_minor <= 100000000)
);

ALTER TABLE rooms ADD COLUMN security_deposit_minor INTEGER CHECK (
	security_deposit_minor IS NULL OR (security_deposit_minor > 0 AND security_deposit_minor <= 100000000)
);

-- ---------------------------------------------------------------------------
-- Payments ledger. One row per charge; it moves
-- pending -> submitted (resident says they paid) -> paid (staff confirms),
-- or pending -> paid directly when staff record cash. Void keeps history.
-- Online gateway fields are reserved for a future provider integration.
-- ---------------------------------------------------------------------------

CREATE TABLE payments (
	id TEXT PRIMARY KEY CHECK (
		length(id) = 36
		AND substr(id, 9, 1) = '-'
		AND substr(id, 14, 1) = '-'
		AND substr(id, 19, 1) = '-'
		AND substr(id, 24, 1) = '-'
	),
	organization_id TEXT NOT NULL,
	resident_profile_id TEXT NOT NULL,
	property_id TEXT,
	stay_id TEXT,
	kind TEXT NOT NULL CHECK (kind IN ('booking', 'security_deposit', 'rent', 'other')),
	description TEXT CHECK (description IS NULL OR length(trim(description)) BETWEEN 1 AND 200),
	amount_minor INTEGER NOT NULL CHECK (amount_minor > 0 AND amount_minor <= 100000000),
	currency TEXT NOT NULL DEFAULT 'INR' CHECK (length(currency) = 3 AND currency = upper(currency)),
	due_date TEXT CHECK (due_date IS NULL OR length(due_date) = 10),
	-- Billing month for rent charges, YYYY-MM.
	period TEXT CHECK (
		period IS NULL
		OR (length(period) = 7 AND substr(period, 5, 1) = '-')
	),
	status TEXT NOT NULL DEFAULT 'pending' CHECK (
		status IN ('pending', 'submitted', 'paid', 'void')
	),
	method TEXT CHECK (
		method IS NULL OR method IN ('cash', 'upi', 'bank_transfer', 'card', 'online')
	),
	reference TEXT CHECK (reference IS NULL OR length(trim(reference)) BETWEEN 1 AND 120),
	submitted_at TEXT,
	paid_at TEXT,
	recorded_by_user_id TEXT,
	created_by_user_id TEXT NOT NULL,
	review_note TEXT CHECK (review_note IS NULL OR length(trim(review_note)) BETWEEN 1 AND 300),
	void_reason TEXT CHECK (void_reason IS NULL OR length(trim(void_reason)) BETWEEN 1 AND 300),
	provider TEXT CHECK (provider IS NULL OR length(trim(provider)) > 0),
	provider_reference TEXT CHECK (provider_reference IS NULL OR length(trim(provider_reference)) > 0),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	CHECK (status IN ('pending', 'void') OR method IS NOT NULL),
	CHECK (status <> 'paid' OR paid_at IS NOT NULL),
	CHECK (status <> 'submitted' OR submitted_at IS NOT NULL),
	UNIQUE (organization_id, id),
	FOREIGN KEY (organization_id, resident_profile_id)
		REFERENCES resident_profiles (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, property_id)
		REFERENCES properties (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, stay_id)
		REFERENCES stays (organization_id, id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, created_by_user_id)
		REFERENCES organization_memberships (organization_id, user_id)
		ON DELETE RESTRICT ON UPDATE CASCADE,
	FOREIGN KEY (organization_id, recorded_by_user_id)
		REFERENCES organization_memberships (organization_id, user_id)
		ON DELETE RESTRICT ON UPDATE CASCADE
) STRICT;

CREATE INDEX idx_payments_org_status_due
ON payments (organization_id, status, due_date);

CREATE INDEX idx_payments_resident
ON payments (organization_id, resident_profile_id, created_at);

CREATE INDEX idx_payments_property
ON payments (organization_id, property_id)
WHERE property_id IS NOT NULL;

-- One live rent charge per resident per billing month.
CREATE UNIQUE INDEX idx_payments_one_rent_per_period
ON payments (organization_id, resident_profile_id, period)
WHERE kind = 'rent' AND period IS NOT NULL AND status <> 'void';

CREATE TRIGGER payments_set_updated_at
AFTER UPDATE ON payments
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
	UPDATE payments
	SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = NEW.id;
END;
