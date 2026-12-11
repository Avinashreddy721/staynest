import { addSecondsIso, nowIso } from "../lib/crypto.ts";
import { NotFoundError, SubscriptionRequiredError, ValidationAppError } from "../lib/errors.ts";
import type {
	EffectiveSubscriptionStatus,
	PlanListResponse,
	PlanResponse,
	SubscriptionResponse,
	SubscriptionStatus,
} from "../../shared/types/subscription.ts";
import {
	countSubscriptionUsage,
	findPlan,
	findSubscription,
	listPlans,
	upsertSubscriptionStatement,
	type PlanRow,
	type SubscriptionRow,
} from "../repositories/subscription-repository.ts";
import { assertCanViewResidents, type ActiveMembership } from "./authorization-service.ts";

export function toPlanResponse(row: PlanRow): PlanResponse {
	return {
		id: row.id,
		name: row.name,
		description: row.description,
		maxProperties: row.max_properties,
		maxBeds: row.max_beds,
		priceMinor: row.price_minor,
		currency: row.currency,
		trialDays: row.trial_days,
	};
}

/** Public: plans shown on the landing page. */
export async function listPublicPlans(db: D1Database): Promise<PlanListResponse> {
	const rows = await listPlans(db, true);
	return { items: rows.map(toPlanResponse) };
}

/**
 * Derives what the subscription means right now. A trial or paid period that
 * ended without the operator renewing it is `expired`; `past_due` is a grace
 * state that stays entitled until the operator changes it.
 */
export function effectiveStatus(
	row: Pick<SubscriptionRow, "status" | "trial_ends_at" | "current_period_end">,
	now = nowIso(),
): EffectiveSubscriptionStatus {
	if (row.status === "trialing") {
		return row.trial_ends_at !== null && row.trial_ends_at >= now ? "trialing" : "expired";
	}
	if (row.status === "active") {
		return row.current_period_end !== null && row.current_period_end < now ? "expired" : "active";
	}
	return row.status;
}

function isEntitled(status: EffectiveSubscriptionStatus): boolean {
	return status === "trialing" || status === "active" || status === "past_due";
}

export async function getSubscriptionState(
	db: D1Database,
	organizationId: string,
): Promise<SubscriptionResponse> {
	const [row, usage] = await Promise.all([
		findSubscription(db, organizationId),
		countSubscriptionUsage(db, organizationId),
	]);

	if (!row) {
		// Organizations without a subscription row predate billing and are unrestricted.
		return {
			organizationId,
			planId: null,
			planName: "Unlimited",
			status: "active",
			entitled: true,
			trialEndsAt: null,
			currentPeriodEnd: null,
			limits: { maxProperties: null, maxBeds: null },
			usage,
			priceMinor: 0,
			currency: "INR",
		};
	}

	const status = effectiveStatus(row);
	return {
		organizationId,
		planId: row.plan_id,
		planName: row.plan_name,
		status,
		entitled: isEntitled(status),
		trialEndsAt: row.trial_ends_at,
		currentPeriodEnd: row.current_period_end,
		limits: { maxProperties: row.max_properties, maxBeds: row.max_beds },
		usage,
		priceMinor: row.price_minor,
		currency: row.currency,
	};
}

/** owner/admin/staff. */
export async function getOrganizationSubscription(
	db: D1Database,
	membership: ActiveMembership,
): Promise<SubscriptionResponse> {
	assertCanViewResidents(membership);
	return getSubscriptionState(db, membership.organizationId);
}

function assertEntitled(state: SubscriptionResponse): void {
	if (!state.entitled) {
		throw new SubscriptionRequiredError(
			state.status === "expired"
				? "Your trial or subscription period has ended. Choose a plan to keep adding properties and beds."
				: "Your subscription is not active. Contact support to reactivate it.",
		);
	}
}

export async function assertCanAddProperty(db: D1Database, organizationId: string): Promise<void> {
	const state = await getSubscriptionState(db, organizationId);
	assertEntitled(state);
	const max = state.limits.maxProperties;
	if (max !== null && state.usage.properties >= max) {
		throw new SubscriptionRequiredError(
			`Your ${state.planName} plan allows ${max} propert${max === 1 ? "y" : "ies"}. Upgrade to add more hostels.`,
		);
	}
}

export async function assertCanAddBed(db: D1Database, organizationId: string): Promise<void> {
	const state = await getSubscriptionState(db, organizationId);
	assertEntitled(state);
	const max = state.limits.maxBeds;
	if (max !== null && state.usage.beds >= max) {
		throw new SubscriptionRequiredError(
			`Your ${state.planName} plan allows ${max} beds. Upgrade to add more beds.`,
		);
	}
}

export type OperatorSubscriptionInput = {
	planId: string;
	status: SubscriptionStatus;
	/** ISO timestamp. Required for `trialing`. */
	trialEndsAt?: string | null;
	currentPeriodEnd?: string | null;
	billingNote?: string | null;
	/** Convenience for `active`: start a period of this many days from now. */
	periodDays?: number;
};

/**
 * Operator-only (guarded by PLATFORM_ADMIN_SECRET in the route). Activates or
 * changes an organization's plan after payment was collected outside the app.
 */
export async function setOrganizationSubscription(
	db: D1Database,
	organizationId: string,
	input: OperatorSubscriptionInput,
): Promise<SubscriptionResponse> {
	const organization = await db
		.prepare("SELECT id FROM organizations WHERE id = ?")
		.bind(organizationId)
		.first<{ id: string }>();
	if (!organization) {
		throw new NotFoundError("Organization not found");
	}
	if (!(await findPlan(db, input.planId))) {
		throw new ValidationAppError("Unknown plan");
	}

	const now = nowIso();
	let trialEndsAt = input.trialEndsAt ?? null;
	let periodStart: string | null = null;
	let periodEnd = input.currentPeriodEnd ?? null;

	if (input.status === "trialing") {
		if (!trialEndsAt) {
			throw new ValidationAppError("trialEndsAt is required for a trialing subscription");
		}
	} else {
		trialEndsAt = null;
	}
	if (input.status === "active" || input.status === "past_due") {
		periodStart = now;
		if (!periodEnd && input.periodDays) {
			periodEnd = addSecondsIso(input.periodDays * 24 * 60 * 60);
		}
	}

	await upsertSubscriptionStatement(db, {
		organizationId,
		planId: input.planId,
		status: input.status,
		trialEndsAt,
		currentPeriodStart: periodStart,
		currentPeriodEnd: periodEnd,
		billingNote: input.billingNote?.trim() || null,
	}).run();

	return getSubscriptionState(db, organizationId);
}
