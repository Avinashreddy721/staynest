export type SubscriptionStatus = "trialing" | "active" | "past_due" | "cancelled";

export type PlanRow = {
	id: string;
	name: string;
	description: string | null;
	max_properties: number;
	max_beds: number;
	price_minor: number;
	currency: string;
	trial_days: number;
	is_public: number;
	sort_order: number;
};

export type SubscriptionRow = {
	organization_id: string;
	plan_id: string;
	status: SubscriptionStatus;
	trial_ends_at: string | null;
	current_period_start: string | null;
	current_period_end: string | null;
	billing_note: string | null;
	updated_at: string;
	plan_name: string;
	max_properties: number;
	max_beds: number;
	price_minor: number;
	currency: string;
};

const PLAN_SELECT = `SELECT
	id, name, description, max_properties, max_beds, price_minor, currency,
	trial_days, is_public, sort_order
FROM subscription_plans`;

export async function listPlans(db: D1Database, publicOnly: boolean): Promise<PlanRow[]> {
	const result = await db
		.prepare(`${PLAN_SELECT} WHERE (?1 = 0 OR is_public = 1) ORDER BY sort_order ASC, id ASC`)
		.bind(publicOnly ? 1 : 0)
		.all<PlanRow>();
	return result.results;
}

export async function findPlan(db: D1Database, planId: string): Promise<PlanRow | null> {
	return db.prepare(`${PLAN_SELECT} WHERE id = ?`).bind(planId).first<PlanRow>();
}

export async function findSubscription(
	db: D1Database,
	organizationId: string,
): Promise<SubscriptionRow | null> {
	return db
		.prepare(
			`SELECT
				s.organization_id, s.plan_id, s.status, s.trial_ends_at,
				s.current_period_start, s.current_period_end, s.billing_note, s.updated_at,
				p.name AS plan_name, p.max_properties, p.max_beds, p.price_minor, p.currency
			FROM organization_subscriptions s
			INNER JOIN subscription_plans p ON p.id = s.plan_id
			WHERE s.organization_id = ?`,
		)
		.bind(organizationId)
		.first<SubscriptionRow>();
}

export type SubscriptionUsageRow = { properties: number; beds: number };

export async function countSubscriptionUsage(
	db: D1Database,
	organizationId: string,
): Promise<SubscriptionUsageRow> {
	const row = await db
		.prepare(
			`SELECT
				(SELECT COUNT(*) FROM properties WHERE organization_id = ?1) AS properties,
				(SELECT COUNT(*) FROM beds WHERE organization_id = ?1) AS beds`,
		)
		.bind(organizationId)
		.first<SubscriptionUsageRow>();
	return row ?? { properties: 0, beds: 0 };
}

export function insertSubscriptionStatement(
	db: D1Database,
	input: {
		organizationId: string;
		planId: string;
		status: SubscriptionStatus;
		trialEndsAt: string | null;
		currentPeriodStart: string | null;
		currentPeriodEnd: string | null;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO organization_subscriptions (
				organization_id, plan_id, status, trial_ends_at, current_period_start, current_period_end
			) VALUES (?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			input.organizationId,
			input.planId,
			input.status,
			input.trialEndsAt,
			input.currentPeriodStart,
			input.currentPeriodEnd,
		);
}

/** Operator-controlled create-or-replace of an organization's subscription. */
export function upsertSubscriptionStatement(
	db: D1Database,
	input: {
		organizationId: string;
		planId: string;
		status: SubscriptionStatus;
		trialEndsAt: string | null;
		currentPeriodStart: string | null;
		currentPeriodEnd: string | null;
		billingNote: string | null;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO organization_subscriptions (
				organization_id, plan_id, status, trial_ends_at,
				current_period_start, current_period_end, billing_note
			) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
			ON CONFLICT (organization_id) DO UPDATE SET
				plan_id = excluded.plan_id,
				status = excluded.status,
				trial_ends_at = excluded.trial_ends_at,
				current_period_start = excluded.current_period_start,
				current_period_end = excluded.current_period_end,
				billing_note = excluded.billing_note`,
		)
		.bind(
			input.organizationId,
			input.planId,
			input.status,
			input.trialEndsAt,
			input.currentPeriodStart,
			input.currentPeriodEnd,
			input.billingNote,
		);
}
