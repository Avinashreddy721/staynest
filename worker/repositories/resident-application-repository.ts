export type ApplicationStatus = "pending" | "approved" | "rejected" | "withdrawn";

export type ResidentApplicationRow = {
	id: string;
	organization_id: string;
	user_id: string;
	requested_property_id: string | null;
	status: ApplicationStatus;
};

export type ResidentApplicationDetailRow = ResidentApplicationRow & {
	submitted_at: string;
	reviewed_by_user_id: string | null;
	reviewed_at: string | null;
	rejection_reason: string | null;
	applicant_name: string;
	applicant_email: string;
	applicant_phone: string | null;
	applicant_email_verified_at: string | null;
	applicant_status: "active" | "disabled";
	requested_property_name: string | null;
	reviewed_by_name: string | null;
};

const APPLICATION_DETAIL_SELECT = `SELECT
	ra.id, ra.organization_id, ra.user_id, ra.requested_property_id, ra.status,
	ra.submitted_at, ra.reviewed_by_user_id, ra.reviewed_at, ra.rejection_reason,
	u.full_name AS applicant_name,
	u.email AS applicant_email,
	u.phone AS applicant_phone,
	u.email_verified_at AS applicant_email_verified_at,
	u.status AS applicant_status,
	p.name AS requested_property_name,
	rv.full_name AS reviewed_by_name
FROM resident_applications ra
INNER JOIN users u ON u.id = ra.user_id
LEFT JOIN properties p
	ON p.organization_id = ra.organization_id AND p.id = ra.requested_property_id
LEFT JOIN users rv ON rv.id = ra.reviewed_by_user_id`;

export async function findPendingApplication(
	db: D1Database,
	organizationId: string,
	userId: string,
): Promise<ResidentApplicationRow | null> {
	return db
		.prepare(
			`SELECT id, organization_id, user_id, requested_property_id, status
			FROM resident_applications
			WHERE organization_id = ?
				AND user_id = ?
				AND status = 'pending'`,
		)
		.bind(organizationId, userId)
		.first<ResidentApplicationRow>();
}

export function insertResidentApplicationStatement(
	db: D1Database,
	input: {
		id: string;
		organizationId: string;
		userId: string;
		requestedPropertyId: string | null;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO resident_applications (
				id, organization_id, user_id, requested_property_id, status
			) VALUES (?, ?, ?, ?, 'pending')`,
		)
		.bind(
			input.id,
			input.organizationId,
			input.userId,
			input.requestedPropertyId,
		);
}

export async function listApplications(
	db: D1Database,
	organizationId: string,
	filter: { status?: ApplicationStatus; limit: number; offset: number },
): Promise<ResidentApplicationDetailRow[]> {
	const result = await db
		.prepare(
			`${APPLICATION_DETAIL_SELECT}
			WHERE ra.organization_id = ?1
				AND (?2 IS NULL OR ra.status = ?2)
			ORDER BY ra.submitted_at DESC, ra.id ASC
			LIMIT ?3 OFFSET ?4`,
		)
		.bind(organizationId, filter.status ?? null, filter.limit, filter.offset)
		.all<ResidentApplicationDetailRow>();
	return result.results;
}

export async function findApplication(
	db: D1Database,
	organizationId: string,
	applicationId: string,
): Promise<ResidentApplicationDetailRow | null> {
	return db
		.prepare(
			`${APPLICATION_DETAIL_SELECT}
			WHERE ra.organization_id = ? AND ra.id = ?`,
		)
		.bind(organizationId, applicationId)
		.first<ResidentApplicationDetailRow>();
}

/** Applications submitted by one user to one organization (newest first). */
export async function listApplicationsForUser(
	db: D1Database,
	organizationId: string,
	userId: string,
): Promise<ResidentApplicationDetailRow[]> {
	const result = await db
		.prepare(
			`${APPLICATION_DETAIL_SELECT}
			WHERE ra.organization_id = ? AND ra.user_id = ?
			ORDER BY ra.submitted_at DESC, ra.id ASC`,
		)
		.bind(organizationId, userId)
		.all<ResidentApplicationDetailRow>();
	return result.results;
}

/**
 * First statement of the approval batch. Only transitions a pending
 * application whose applicant has a verified email and an active account.
 * Callers must check `meta.changes > 0` before treating the approval as done.
 */
export function approveApplicationStatement(
	db: D1Database,
	input: {
		organizationId: string;
		applicationId: string;
		reviewerUserId: string;
		reviewedAt: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE resident_applications
			SET status = 'approved',
				reviewed_by_user_id = ?1,
				reviewed_at = ?2
			WHERE id = ?3
				AND organization_id = ?4
				AND status = 'pending'
				AND EXISTS (
					SELECT 1
					FROM users u
					WHERE u.id = resident_applications.user_id
						AND u.email_verified_at IS NOT NULL
						AND u.status = 'active'
				)`,
		)
		.bind(
			input.reviewerUserId,
			input.reviewedAt,
			input.applicationId,
			input.organizationId,
		);
}

/** Transitions a pending application to rejected. Check `meta.changes > 0`. */
export function rejectApplicationStatement(
	db: D1Database,
	input: {
		organizationId: string;
		applicationId: string;
		reviewerUserId: string;
		reviewedAt: string;
		reason: string | null;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE resident_applications
			SET status = 'rejected',
				reviewed_by_user_id = ?1,
				reviewed_at = ?2,
				rejection_reason = ?3
			WHERE id = ?4
				AND organization_id = ?5
				AND status = 'pending'`,
		)
		.bind(
			input.reviewerUserId,
			input.reviewedAt,
			input.reason,
			input.applicationId,
			input.organizationId,
		);
}
