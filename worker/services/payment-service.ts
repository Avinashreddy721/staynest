import { nowIso } from "../lib/crypto.ts";
import { isValidIsoDate, todayIsoDate } from "../lib/dates.ts";
import { ConflictError, ForbiddenError, NotFoundError, ValidationAppError } from "../lib/errors.ts";
import { blankToNull, changesOf, isUniqueViolation } from "../lib/sql.ts";
import type {
	GenerateRentResponse,
	MyPaymentListResponse,
	PaymentListResponse,
	PaymentResponse,
	PaymentSummaryResponse,
} from "../../shared/types/payments.ts";
import {
	countActiveStays,
	findPayment,
	findRoomPricing,
	generateRentStatement,
	getPaymentSummary,
	insertPaymentStatement,
	listPayments as listPaymentRows,
	listPaymentsForUser,
	listRentRecipients,
	recordPaymentStatement,
	rejectSubmissionStatement,
	submitPaymentStatement,
	voidPaymentStatement,
	type PaymentFilter,
	type PaymentKind,
	type PaymentMethod,
	type PaymentRow,
} from "../repositories/payment-repository.ts";
import { findResidentProfile, findResidentProfileByUser } from "../repositories/resident-repository.ts";
import { findStay } from "../repositories/stay-repository.ts";
import {
	assertCanManagePayments,
	assertCanVoidPayments,
	type ActiveMembership,
} from "./authorization-service.ts";

export function toPaymentResponse(row: PaymentRow, today = todayIsoDate()): PaymentResponse {
	return {
		id: row.id,
		organizationId: row.organization_id,
		residentProfileId: row.resident_profile_id,
		residentUserId: row.resident_user_id,
		residentName: row.resident_name,
		residentEmail: row.resident_email,
		propertyId: row.property_id,
		propertyName: row.property_name,
		stayId: row.stay_id,
		kind: row.kind,
		description: row.description,
		amountMinor: row.amount_minor,
		currency: row.currency,
		dueDate: row.due_date,
		period: row.period,
		status: row.status,
		overdue: row.status === "pending" && row.due_date !== null && row.due_date < today,
		method: row.method,
		reference: row.reference,
		submittedAt: row.submitted_at,
		paidAt: row.paid_at,
		recordedByName: row.recorded_by_name,
		reviewNote: row.review_note,
		voidReason: row.void_reason,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

async function requirePayment(
	db: D1Database,
	organizationId: string,
	paymentId: string,
): Promise<PaymentRow> {
	const row = await findPayment(db, organizationId, paymentId);
	if (!row) {
		throw new NotFoundError("Payment not found");
	}
	return row;
}

/** owner/admin/staff. */
export async function listPayments(
	db: D1Database,
	membership: ActiveMembership,
	filter: Omit<PaymentFilter, "overdueBefore"> & { overdueOnly?: boolean },
): Promise<PaymentListResponse> {
	assertCanManagePayments(membership);
	const today = todayIsoDate();
	const rows = await listPaymentRows(db, membership.organizationId, {
		...filter,
		overdueBefore: filter.overdueOnly ? today : undefined,
	});
	return {
		items: rows.map((row) => toPaymentResponse(row, today)),
		limit: filter.limit,
		offset: filter.offset,
	};
}

/** The caller's own charges. Any active member; rows are filtered by the caller's user id. */
export async function listMyPayments(
	db: D1Database,
	membership: ActiveMembership,
): Promise<MyPaymentListResponse> {
	const rows = await listPaymentsForUser(db, membership.organizationId, membership.userId);
	const today = todayIsoDate();
	return { items: rows.map((row) => toPaymentResponse(row, today)) };
}

/** owner/admin/staff. */
export async function getPaymentsSummary(
	db: D1Database,
	membership: ActiveMembership,
): Promise<PaymentSummaryResponse> {
	assertCanManagePayments(membership);
	const today = todayIsoDate();
	const monthStart = `${today.slice(0, 7)}-01T00:00:00.000Z`;
	const row = await getPaymentSummary(db, membership.organizationId, today, monthStart);
	return {
		currency: "INR",
		pendingCount: row.pending_count,
		pendingMinor: row.pending_minor,
		submittedCount: row.submitted_count,
		submittedMinor: row.submitted_minor,
		overdueCount: row.overdue_count,
		overdueMinor: row.overdue_minor,
		collectedThisMonthMinor: row.collected_minor,
	};
}

export type CreatePaymentInput = {
	residentProfileId: string;
	kind: PaymentKind;
	amountMinor: number;
	description?: string | null;
	dueDate?: string | null;
	/** YYYY-MM. Required for rent; derived from `dueDate` when omitted. */
	period?: string | null;
	stayId?: string | null;
};

function periodFrom(input: CreatePaymentInput): string | null {
	if (input.kind !== "rent") {
		return input.period ?? null;
	}
	const period = input.period ?? input.dueDate?.slice(0, 7) ?? null;
	if (!period) {
		throw new ValidationAppError("Rent needs a billing period (YYYY-MM) or a due date");
	}
	return period;
}

/**
 * Creates a pending charge. The resident, stay, and property are resolved
 * inside the caller's organization; the property comes from the stay (or the
 * resident's active stay), never from the client.
 */
export async function createPayment(
	db: D1Database,
	membership: ActiveMembership,
	input: CreatePaymentInput,
): Promise<PaymentResponse> {
	assertCanManagePayments(membership);
	const organizationId = membership.organizationId;

	if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
		throw new ValidationAppError("Amount must be a positive whole number of paise");
	}
	if (input.dueDate && !isValidIsoDate(input.dueDate)) {
		throw new ValidationAppError("dueDate must be a valid YYYY-MM-DD date");
	}

	const profile = await findResidentProfile(db, organizationId, input.residentProfileId);
	if (!profile) {
		throw new NotFoundError("Resident not found");
	}

	let stayId: string | null = null;
	let propertyId: string | null = profile.active_property_id;
	if (input.stayId) {
		const stay = await findStay(db, organizationId, input.stayId);
		if (!stay || stay.resident_profile_id !== profile.id) {
			throw new NotFoundError("Stay not found for this resident");
		}
		stayId = stay.id;
		propertyId = stay.property_id;
	} else if (profile.active_stay_id) {
		stayId = profile.active_stay_id;
	}

	const id = crypto.randomUUID();
	try {
		await insertPaymentStatement(db, {
			id,
			organizationId,
			residentProfileId: profile.id,
			propertyId,
			stayId,
			kind: input.kind,
			description: blankToNull(input.description) ?? null,
			amountMinor: input.amountMinor,
			dueDate: input.dueDate ?? null,
			period: periodFrom(input),
			createdByUserId: membership.userId,
		}).run();
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ConflictError("This resident already has a rent charge for that month");
		}
		throw error;
	}

	return toPaymentResponse(await requirePayment(db, organizationId, id));
}

export type RecordPaymentInput = {
	method: PaymentMethod;
	reference?: string | null;
	/** ISO timestamp the money was received. Defaults to now. */
	paidAt?: string;
};

/**
 * owner/admin/staff. Marks a pending (cash at the desk) or submitted (resident
 * claimed) charge as paid. The status guard in the UPDATE makes a double click
 * or a race with a void a conflict instead of a silent overwrite.
 */
export async function recordPayment(
	db: D1Database,
	membership: ActiveMembership,
	paymentId: string,
	input: RecordPaymentInput,
): Promise<PaymentResponse> {
	assertCanManagePayments(membership);
	const existing = await requirePayment(db, membership.organizationId, paymentId);
	if (existing.status !== "pending" && existing.status !== "submitted") {
		throw new ConflictError(`Payment is already ${existing.status}`);
	}

	let paidAt = nowIso();
	if (input.paidAt) {
		const parsed = Date.parse(input.paidAt);
		if (Number.isNaN(parsed)) {
			throw new ValidationAppError("paidAt must be a valid date and time");
		}
		paidAt = new Date(parsed).toISOString();
	}

	const results = await db.batch([
		recordPaymentStatement(db, {
			organizationId: membership.organizationId,
			paymentId,
			method: input.method,
			reference: blankToNull(input.reference) ?? existing.reference,
			paidAt,
			recordedByUserId: membership.userId,
		}),
	]);
	if (changesOf(results[0]) === 0) {
		throw new ConflictError("Payment changed while being recorded. Reload and try again");
	}
	return toPaymentResponse(await requirePayment(db, membership.organizationId, paymentId));
}

/**
 * A resident says they paid (UPI/bank transfer done outside the app) and
 * submits the method and reference for staff to confirm. Only the resident's
 * own pending charge can be submitted.
 */
export async function submitMyPayment(
	db: D1Database,
	membership: ActiveMembership,
	paymentId: string,
	input: { method: PaymentMethod; reference?: string | null },
): Promise<PaymentResponse> {
	const profile = await findResidentProfileByUser(db, membership.organizationId, membership.userId);
	if (!profile) {
		throw new ForbiddenError("Only residents can submit a payment");
	}
	const existing = await requirePayment(db, membership.organizationId, paymentId);
	if (existing.resident_profile_id !== profile.id) {
		// Another resident's charge looks like it does not exist.
		throw new NotFoundError("Payment not found");
	}
	if (existing.status !== "pending") {
		throw new ConflictError(`Payment is already ${existing.status}`);
	}
	if (input.method === "cash") {
		throw new ValidationAppError("Cash is recorded by staff when they receive it");
	}
	const reference = blankToNull(input.reference) ?? null;
	if (!reference) {
		throw new ValidationAppError("Enter the transaction reference so staff can confirm it");
	}

	const results = await db.batch([
		submitPaymentStatement(db, {
			organizationId: membership.organizationId,
			paymentId,
			residentProfileId: profile.id,
			method: input.method,
			reference,
			submittedAt: nowIso(),
		}),
	]);
	if (changesOf(results[0]) === 0) {
		throw new ConflictError("Payment changed. Reload and try again");
	}
	return toPaymentResponse(await requirePayment(db, membership.organizationId, paymentId));
}

/** owner/admin/staff. Sends a claimed payment back to pending with a note. */
export async function rejectPaymentSubmission(
	db: D1Database,
	membership: ActiveMembership,
	paymentId: string,
	input: { note?: string | null },
): Promise<PaymentResponse> {
	assertCanManagePayments(membership);
	const existing = await requirePayment(db, membership.organizationId, paymentId);
	if (existing.status !== "submitted") {
		throw new ConflictError("Only submitted payments can be sent back");
	}
	const results = await db.batch([
		rejectSubmissionStatement(db, {
			organizationId: membership.organizationId,
			paymentId,
			note: blankToNull(input.note) ?? "Could not verify this payment. Please check the reference.",
		}),
	]);
	if (changesOf(results[0]) === 0) {
		throw new ConflictError("Payment changed. Reload and try again");
	}
	return toPaymentResponse(await requirePayment(db, membership.organizationId, paymentId));
}

/** owner/admin only. Keeps the row for the audit trail. */
export async function voidPayment(
	db: D1Database,
	membership: ActiveMembership,
	paymentId: string,
	input: { reason: string },
): Promise<PaymentResponse> {
	assertCanVoidPayments(membership);
	const existing = await requirePayment(db, membership.organizationId, paymentId);
	if (existing.status === "void") {
		throw new ConflictError("Payment is already void");
	}
	const reason = input.reason.trim();
	if (!reason) {
		throw new ValidationAppError("A reason is required to void a payment");
	}
	const results = await db.batch([
		voidPaymentStatement(db, { organizationId: membership.organizationId, paymentId, reason }),
	]);
	if (changesOf(results[0]) === 0) {
		throw new ConflictError("Payment changed. Reload and try again");
	}
	return toPaymentResponse(await requirePayment(db, membership.organizationId, paymentId));
}

/**
 * Called when an applicant is approved into a bed: creates the security
 * deposit and the first month's rent as pending charges, using the room's
 * prices. Rooms without prices simply create no charges. Not prorated.
 */
export async function createInitialChargesForStay(
	db: D1Database,
	membership: ActiveMembership,
	stay: { id: string; residentProfileId: string; propertyId: string; roomId: string; startDate: string },
): Promise<PaymentResponse[]> {
	assertCanManagePayments(membership);
	const pricing = await findRoomPricing(db, membership.organizationId, stay.roomId);
	if (!pricing) {
		return [];
	}

	const ids: string[] = [];
	const statements: D1PreparedStatement[] = [];
	const add = (
		kind: PaymentKind,
		amountMinor: number,
		description: string,
		period: string | null,
	) => {
		const id = crypto.randomUUID();
		ids.push(id);
		statements.push(
			insertPaymentStatement(db, {
				id,
				organizationId: membership.organizationId,
				residentProfileId: stay.residentProfileId,
				propertyId: stay.propertyId,
				stayId: stay.id,
				kind,
				description,
				amountMinor,
				dueDate: stay.startDate,
				period,
				createdByUserId: membership.userId,
			}),
		);
	};

	if (pricing.security_deposit_minor) {
		add("security_deposit", pricing.security_deposit_minor, "Security deposit", null);
	}
	if (pricing.monthly_rent_minor) {
		const period = stay.startDate.slice(0, 7);
		add("rent", pricing.monthly_rent_minor, `Rent for ${period}`, period);
	}
	if (statements.length === 0) {
		return [];
	}

	await db.batch(statements);
	const today = todayIsoDate();
	const rows = await Promise.all(ids.map((id) => findPayment(db, membership.organizationId, id)));
	return rows.flatMap((row) => (row ? [toPaymentResponse(row, today)] : []));
}

export type GenerateRentInput = {
	/** YYYY-MM */
	period: string;
	/** Defaults to the 5th of the period. */
	dueDate?: string;
	propertyId?: string | null;
};

/** owner/admin only. One rent charge per active stay in a priced room, once per month. */
export async function generateRent(
	db: D1Database,
	membership: ActiveMembership,
	input: GenerateRentInput,
): Promise<{ response: GenerateRentResponse; recipientUserIds: string[] }> {
	assertCanVoidPayments(membership);
	const organizationId = membership.organizationId;
	const dueDate = input.dueDate ?? `${input.period}-05`;
	if (!isValidIsoDate(dueDate)) {
		throw new ValidationAppError("dueDate must be a valid YYYY-MM-DD date");
	}

	const propertyId = input.propertyId ?? null;
	const startedAt = nowIso();
	const activeStays = await countActiveStays(db, organizationId, propertyId);
	const results = await db.batch([
		generateRentStatement(db, {
			organizationId,
			period: input.period,
			dueDate,
			propertyId,
			createdByUserId: membership.userId,
		}),
	]);
	const created = changesOf(results[0]);
	const recipientUserIds =
		created > 0 ? await listRentRecipients(db, organizationId, input.period, startedAt) : [];

	return {
		response: {
			message:
				created > 0
					? `Created ${created} rent charge${created === 1 ? "" : "s"} for ${input.period}.`
					: `No new rent charges for ${input.period}.`,
			period: input.period,
			created,
			skipped: Math.max(0, activeStays - created),
		},
		recipientUserIds,
	};
}
