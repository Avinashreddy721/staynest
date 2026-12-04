import { nowIso } from "../lib/crypto.ts";
import { ConflictError, NotFoundError, ValidationAppError } from "../lib/errors.ts";
import { blankToNull, changesOf, isUniqueViolation } from "../lib/sql.ts";
import type {
	ApplicationStatus,
	ApproveApplicationResponse,
	MyApplicationListResponse,
	MyApplicationResponse,
	RejectApplicationResponse,
	ResidentApplicationListResponse,
	ResidentApplicationResponse,
} from "../../shared/types/residents.ts";
import {
	insertResidentMembershipForApprovalStatement,
} from "../repositories/membership-repository.ts";
import {
	approveApplicationStatement,
	findApplication,
	listApplications as listApplicationRows,
	listApplicationsForUser,
	rejectApplicationStatement,
	type ResidentApplicationDetailRow,
} from "../repositories/resident-application-repository.ts";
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
	};
}

function toMyApplicationResponse(row: ResidentApplicationDetailRow): MyApplicationResponse {
	return {
		id: row.id,
		organizationId: row.organization_id,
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
export async function approveResidentApplication(
	db: D1Database,
	membership: ActiveMembership,
	applicationId: string,
): Promise<ApproveApplicationResponse> {
	assertCanReviewApplications(membership);
	const existing = await requireApplication(db, membership.organizationId, applicationId);
	if (existing.status !== "pending") {
		throwForUnreviewable(existing, "approve");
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

	return {
		message: "Application approved",
		application: toApplicationResponse(application),
		residentProfileId: profile.id,
	};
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
