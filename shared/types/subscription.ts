export type SubscriptionStatus = "trialing" | "active" | "past_due" | "cancelled";

/** `expired` is derived: a trial or paid period that has ended without renewal. */
export type EffectiveSubscriptionStatus = SubscriptionStatus | "expired";

export type PlanResponse = {
	id: string;
	name: string;
	description: string | null;
	maxProperties: number;
	maxBeds: number;
	/** Price per month in minor currency units (paise for INR). */
	priceMinor: number;
	currency: string;
	trialDays: number;
};

export type PlanListResponse = {
	items: PlanResponse[];
};

export type SubscriptionResponse = {
	organizationId: string;
	planId: string | null;
	planName: string;
	status: EffectiveSubscriptionStatus;
	/** False when the trial/period ended or the subscription was cancelled: no new properties or beds. */
	entitled: boolean;
	trialEndsAt: string | null;
	currentPeriodEnd: string | null;
	/** Null means unlimited (organization has no subscription row). */
	limits: { maxProperties: number | null; maxBeds: number | null };
	usage: { properties: number; beds: number };
	priceMinor: number;
	currency: string;
};
