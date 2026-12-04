export type MembershipRow = {
	id: string;
	organization_id: string;
	user_id: string;
	role: "owner" | "admin" | "staff" | "resident";
	status: "active" | "suspended";
	organization_name: string;
	organization_slug: string;
};

export type MembershipAccessRow = {
	id: string;
	organization_id: string;
	user_id: string;
	role: "owner" | "admin" | "staff" | "resident";
	status: "active" | "suspended";
	organization_status: "active" | "suspended";
	user_status: "active" | "disabled";
};

export async function listMembershipsForUser(
	db: D1Database,
	userId: string,
): Promise<MembershipRow[]> {
	const result = await db
		.prepare(
			`SELECT
				m.id,
				m.organization_id,
				m.user_id,
				m.role,
				m.status,
				o.name AS organization_name,
				o.slug AS organization_slug
			FROM organization_memberships m
			INNER JOIN organizations o ON o.id = m.organization_id
			WHERE m.user_id = ?
			ORDER BY o.name ASC`,
		)
		.bind(userId)
		.all<MembershipRow>();

	return result.results;
}

/** Membership plus organization/user status for authorization decisions. */
export async function findMembershipByOrganizationAndUser(
	db: D1Database,
	organizationId: string,
	userId: string,
): Promise<MembershipAccessRow | null> {
	return db
		.prepare(
			`SELECT
				m.id,
				m.organization_id,
				m.user_id,
				m.role,
				m.status,
				o.status AS organization_status,
				u.status AS user_status
			FROM organization_memberships m
			INNER JOIN organizations o ON o.id = m.organization_id
			INNER JOIN users u ON u.id = m.user_id
			WHERE m.organization_id = ?
				AND m.user_id = ?`,
		)
		.bind(organizationId, userId)
		.first<MembershipAccessRow>();
}

export function insertMembershipStatement(
	db: D1Database,
	input: {
		id: string;
		organizationId: string;
		userId: string;
		role: "owner" | "admin" | "staff" | "resident";
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO organization_memberships (id, organization_id, user_id, role, status)
			VALUES (?, ?, ?, ?, 'active')`,
		)
		.bind(input.id, input.organizationId, input.userId, input.role);
}

/**
 * Inserts a resident membership only when the application was approved by this
 * exact review (same reviewer and timestamp). Used inside the approval batch so
 * a lost race inserts zero rows instead of a stray membership.
 */
export function insertResidentMembershipForApprovalStatement(
	db: D1Database,
	input: {
		membershipId: string;
		organizationId: string;
		applicationId: string;
		reviewerUserId: string;
		reviewedAt: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO organization_memberships (id, organization_id, user_id, role, status)
			SELECT ?1, ra.organization_id, ra.user_id, 'resident', 'active'
			FROM resident_applications ra
			WHERE ra.id = ?2
				AND ra.organization_id = ?3
				AND ra.status = 'approved'
				AND ra.reviewed_by_user_id = ?4
				AND ra.reviewed_at = ?5`,
		)
		.bind(
			input.membershipId,
			input.applicationId,
			input.organizationId,
			input.reviewerUserId,
			input.reviewedAt,
		);
}
