import { nowIso } from "../lib/crypto.ts";
import { isValidIsoDate, todayIsoDate } from "../lib/dates.ts";
import { AppError, ConflictError, NotFoundError, ValidationAppError } from "../lib/errors.ts";
import { blankToNull, changesOf, isUniqueViolation } from "../lib/sql.ts";
import type {
	ApplicationDetails,
	ApplicationStatus,
	ApproveApplicationResponse,
	MyApplicationListResponse,
	MyApplicationResponse,
	RejectApplicationResponse,
	WithdrawApplicationResponse,
	ResidentApplicationListResponse,
	ResidentApplicationResponse,
} from "../../shared/types/residents.ts";
import type { PaymentResponse } from "../../shared/types/payments.ts";
import type { StayResponse } from "../../shared/types/stays.ts";
import {
	findMembershipByOrganizationAndUser as findMembership,
	insertResidentMembershipForApprovalStatement,
} from "../repositories/membership-repository.ts";
import {
	approveApplicationStatement,
	findApplication,
	insertResidentApplicationStatement,
	listApplicationsForUserAcrossOrganizations,
	withdrawApplicationStatement,
	type ApplicationDetailsInput,
	listApplications as listApplicationRows,
	listApplicationsForUser,
	rejectApplicationStatement,
	type ResidentApplicationDetailRow,
} from "../repositories/resident-application-repository.ts";
import {
	findOrganizationById,
	propertyBelongsToOrganization,
} from "../repositories/organization-repository.ts";
import { createInitialChargesForStay } from "./payment-service.ts";
import { createStay } from "./stay-service.ts";
import {
	findResidentProfileByUser,
	insertResidentProfileForApprovalStatement,
} from "../repositories/resident-repository.ts";
import {
	assertCanReviewApplications,
	assertCanViewApplications,
	requireAuthenticatedUser,
	type ActiveMembership,
} from "./authorization-service.ts";
import type { UserRow } from "../repositories/user-repository.ts";

function toApplicationResponse(row: ResidentApplicationDetailRow): ResidentApplicationResponse {
	return {
		id: row.id,
		organizationId: row.organization_id,
		userId: row.user_id,
		applicantName: row.applicant_name,
		applicantEmail: row.applicant_email,
		applicantPhone: row.applicant_phone,
		applicantEmailVerified: row.applicant_email_verified_at !== null,
		requestedPropertyId: row.requested_property_id,
		requestedPropertyName: row.requested_property_name,
		status: row.status,
		submittedAt: row.submitted_at,
		reviewedByUserId: row.reviewed_by_user_id,
		reviewedByName: row.reviewed_by_name,
		reviewedAt: row.reviewed_at,
		rejectionReason: row.rejection_reason,
		...toDetails(row),
	};
}

function toDetails(row: ResidentApplicationDetailRow): ApplicationDetails {
	return {
		phone: row.phone,
		desiredMoveInDate: row.desired_move_in_date,
		preferredSharing: row.preferred_sharing,
		occupation: row.occupation,
		emergencyContactName: row.emergency_contact_name,
		emergencyContactPhone: row.emergency_contact_phone,
		notes: row.notes,
	};
}

export function toMyApplicationResponse(row: ResidentApplicationDetailRow): MyApplicationResponse {
	return {
		id: row.id,
		organizationId: row.organization_id,
		organizationName: row.organization_name,
		...toDetails(row),
		requestedPropertyId: row.requested_property_id,
		requestedPropertyName: row.requested_property_name,
		status: row.status,
		submittedAt: row.submitted_at,
		reviewedAt: row.reviewed_at,
		rejectionReason: row.rejection_reason,
	};
}

async function requireApplication(
	db: D1Database,
	organizationId: string,
	applicationId: string,
): Promise<ResidentApplicationDetailRow> {
	const row = await findApplication(db, organizationId, applicationId);
	if (!row) {
		throw new NotFoundError("Application not found");
	}
	return row;
}

/** owner/admin/staff. */
export async function listResidentApplications(
	db: D1Database,
	membership: ActiveMembership,
	filter: { status?: ApplicationStatus; limit: number; offset: number },
): Promise<ResidentApplicationListResponse> {
	assertCanViewApplications(membership);
	const rows = await listApplicationRows(db, membership.organizationId, filter);
	return {
		items: rows.map(toApplicationResponse),
		limit: filter.limit,
		offset: filter.offset,
	};
}

/** owner/admin/staff. */
export async function getResidentApplication(
	db: D1Database,
	membership: ActiveMembership,
	applicationId: string,
): Promise<ResidentApplicationResponse> {
	assertCanViewApplications(membership);
	return toApplicationResponse(
		await requireApplication(db, membership.organizationId, applicationId),
	);
}

/**
 * The caller's own applications to this organization. Applicants have no
 * membership until approval, so this only needs an authenticated user and the
 * rows are filtered by user id, never by a client-supplied user.
 */
export async function listMyApplications(
	db: D1Database,
	user: UserRow | null,
	organizationId: string,
): Promise<MyApplicationListResponse> {
	const authenticated = requireAuthenticatedUser(user);
	const rows = await listApplicationsForUser(db, organizationId, authenticated.id);
	return { items: rows.map(toMyApplicationResponse) };
}

/** Explains why an approval/rejection update changed zero rows. */
function throwForUnreviewable(
	application: ResidentApplicationDetailRow,
	action: "approve" | "reject",
): never {
	if (application.status !== "pending") {
		throw new ConflictError(`Application is already ${application.status}`);
	}
	if (action === "approve") {
		if (application.applicant_email_verified_at === null) {
			throw new ValidationAppError("Applicant has not verified their email address");
		}
		if (application.applicant_status !== "active") {
			throw new ValidationAppError("Applicant account is disabled");
		}
	}
	throw new ConflictError("Application changed while being reviewed. Reload and try again");
}

/**
 * owner/admin only. One D1 batch (a single transaction):
 *  1. UPDATE application pending -> approved, only when still pending and the
 *     applicant's email is verified (WHERE ... EXISTS).
 *  2. INSERT resident membership (SELECT guarded on this exact review).
 *  3. INSERT resident profile (same guard).
 * Statements 2 and 3 insert zero rows when 1 lost a race, so a concurrent
 * approval can never create a duplicate or stray membership. The batch result
 * of statement 1 is checked for `changes > 0`; a UNIQUE violation (membership
 * already exists) aborts and rolls back the whole batch.
 */
export type ApproveOptions = {
	/** Reserve this bed for the new resident (planned stay + charges). */
	bedId?: string | null;
	/** YYYY-MM-DD. Defaults to the applicant's desired move-in date, then today. */
	startDate?: string | null;
};

export async function approveResidentApplication(
	db: D1Database,
	membership: ActiveMembership,
	applicationId: string,
	options: ApproveOptions = {},
): Promise<ApproveApplicationResponse> {
	assertCanReviewApplications(membership);
	const existing = await requireApplication(db, membership.organizationId, applicationId);
	if (existing.status !== "pending") {
		throwForUnreviewable(existing, "approve");
	}

	const startDate = options.startDate ?? existing.desired_move_in_date ?? todayIsoDate();
	if (options.bedId && !isValidIsoDate(startDate)) {
		throw new ValidationAppError("startDate must be a valid YYYY-MM-DD date");
	}

	const reviewedAt = nowIso();
	const input = {
		organizationId: membership.organizationId,
		applicationId,
		reviewerUserId: membership.userId,
		reviewedAt,
	};

	let results: D1Result[];
	try {
		results = await db.batch([
			approveApplicationStatement(db, input),
			insertResidentMembershipForApprovalStatement(db, {
				...input,
				membershipId: crypto.randomUUID(),
			}),
			insertResidentProfileForApprovalStatement(db, {
				...input,
				profileId: crypto.randomUUID(),
			}),
		]);
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ConflictError("Applicant already has a membership in this organization");
		}
		throw error;
	}

	if (changesOf(results[0]) === 0) {
		const latest = await requireApplication(db, membership.organizationId, applicationId);
		throwForUnreviewable(latest, "approve");
	}

	const application = await requireApplication(db, membership.organizationId, applicationId);
	const profile = await findResidentProfileByUser(db, membership.organizationId, application.user_id);
	if (!profile) {
		throw new Error("resident profile missing after approval");
	}

	// The approval is committed. Placing the resident in a bed is a follow-up
	// that may fail (bed taken meanwhile); that must not undo the approval, so
	// report it as a warning for the manager to resolve.
	let stay: StayResponse | null = null;
	let charges: PaymentResponse[] = [];
	let reservationWarning: string | null = null;
	if (options.bedId) {
		try {
			stay = await createStay(db, membership, {
				residentProfileId: profile.id,
				bedId: options.bedId,
				startDate,
				status: "planned",
				reserveBed: true,
			});
			charges = await createInitialChargesForStay(db, membership, stay);
		} catch (error) {
			if (!(error instanceof AppError)) {
				throw error;
			}
			reservationWarning = `Approved, but the bed could not be reserved: ${error.message}`;
		}
	}

	return {
		message: "Application approved",
		application: toApplicationResponse(application),
		residentProfileId: profile.id,
		stay,
		charges,
		reservationWarning,
	};
}

export type SubmitApplicationInput = ApplicationDetailsInput & {
	requestedPropertyId?: string | null;
};

/**
 * Any signed-in user applies to an organization (a second hostel business, or
 * another property of the same one) without creating another account.
 */
export async function submitResidentApplication(
	db: D1Database,
	user: UserRow | null,
	organizationId: string,
	input: SubmitApplicationInput,
): Promise<{ response: WithdrawApplicationResponse; applicantName: string }> {
	const authenticated = requireAuthenticatedUser(user);

	const organization = await findOrganizationById(db, organizationId);
	if (!organization || organization.status !== "active") {
		throw new ValidationAppError("Organization is not available");
	}
	if (input.requestedPropertyId) {
		const belongs = await propertyBelongsToOrganization(
			db,
			organizationId,
			input.requestedPropertyId,
		);
		if (!belongs) {
			throw new ValidationAppError("Property does not belong to the organization");
		}
	}

	const existingMembership = await findMembership(db, organizationId, authenticated.id);
	if (existingMembership) {
		throw new ConflictError("You already have a role in this organization");
	}

	const { requestedPropertyId, ...details } = input;
	const applicationId = crypto.randomUUID();
	try {
		await db.batch([
			insertResidentApplicationStatement(db, {
				id: applicationId,
				organizationId,
				userId: authenticated.id,
				requestedPropertyId: requestedPropertyId ?? null,
				details,
			}),
		]);
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ConflictError("You already have a pending application here");
		}
		throw error;
	}

	const row = await requireApplication(db, organizationId, applicationId);
	return {
		response: {
			message: "Application submitted",
			application: toMyApplicationResponse(row),
		},
		applicantName: authenticated.full_name,
	};
}

/** The applicant withdraws their own pending application. */
export async function withdrawMyApplication(
	db: D1Database,
	user: UserRow | null,
	organizationId: string,
	applicationId: string,
): Promise<WithdrawApplicationResponse> {
	const authenticated = requireAuthenticatedUser(user);
	const existing = await findApplication(db, organizationId, applicationId);
	if (!existing || existing.user_id !== authenticated.id) {
		throw new NotFoundError("Application not found");
	}
	if (existing.status !== "pending") {
		throw new ConflictError(`Application is already ${existing.status}`);
	}

	const results = await db.batch([
		withdrawApplicationStatement(db, {
			organizationId,
			applicationId,
			userId: authenticated.id,
			withdrawnAt: nowIso(),
		}),
	]);
	if (changesOf(results[0]) === 0) {
		throw new ConflictError("Application changed. Reload and try again");
	}

	return {
		message: "Application withdrawn",
		application: toMyApplicationResponse(
			await requireApplication(db, organizationId, applicationId),
		),
	};
}

/** Every application the caller has made, across organizations. */
export async function listMyApplicationsAcrossOrganizations(
	db: D1Database,
	user: UserRow | null,
): Promise<MyApplicationListResponse> {
	const authenticated = requireAuthenticatedUser(user);
	const rows = await listApplicationsForUserAcrossOrganizations(db, authenticated.id);
	return { items: rows.map(toMyApplicationResponse) };
}

/** owner/admin only. Does not require the applicant to have verified their email. */
export async function rejectResidentApplication(
	db: D1Database,
	membership: ActiveMembership,
	applicationId: string,
	input: { reason?: string | null },
): Promise<RejectApplicationResponse> {
	assertCanReviewApplications(membership);
	const existing = await requireApplication(db, membership.organizationId, applicationId);
	if (existing.status !== "pending") {
		throwForUnreviewable(existing, "reject");
	}

	const results = await db.batch([
		rejectApplicationStatement(db, {
			organizationId: membership.organizationId,
			applicationId,
			reviewerUserId: membership.userId,
			reviewedAt: nowIso(),
			reason: blankToNull(input.reason) ?? null,
		}),
	]);

	if (changesOf(results[0]) === 0) {
		const latest = await requireApplication(db, membership.organizationId, applicationId);
		throwForUnreviewable(latest, "reject");
	}

	return {
		message: "Application rejected",
		application: toApplicationResponse(
			await requireApplication(db, membership.organizationId, applicationId),
		),
	};
}
