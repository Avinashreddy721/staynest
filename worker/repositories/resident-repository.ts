import { buildPatchStatement, escapeLike } from "../lib/sql.ts";

export type ResidentProfileRow = {
	id: string;
	organization_id: string;
	user_id: string;
	phone: string | null;
	emergency_contact_name: string | null;
	emergency_contact_phone: string | null;
	created_at: string;
	updated_at: string;
	full_name: string;
	email: string;
	membership_status: "active" | "suspended";
	active_stay_id: string | null;
	active_stay_start_date: string | null;
	active_property_id: string | null;
	active_property_name: string | null;
	active_room_id: string | null;
	active_room_name: string | null;
	active_bed_id: string | null;
	active_bed_label: string | null;
};

export type ResidentProfilePatch = {
	phone?: string | null;
	emergencyContactName?: string | null;
	emergencyContactPhone?: string | null;
};

const RESIDENT_PATCH_COLUMNS = {
	phone: "phone",
	emergencyContactName: "emergency_contact_name",
	emergencyContactPhone: "emergency_contact_phone",
} as const;

const RESIDENT_SELECT = `SELECT
	rp.id, rp.organization_id, rp.user_id, rp.phone,
	rp.emergency_contact_name, rp.emergency_contact_phone,
	rp.created_at, rp.updated_at,
	u.full_name, u.email,
	m.status AS membership_status,
	s.id AS active_stay_id,
	s.start_date AS active_stay_start_date,
	s.property_id AS active_property_id,
	p.name AS active_property_name,
	s.room_id AS active_room_id,
	r.name AS active_room_name,
	s.bed_id AS active_bed_id,
	b.label AS active_bed_label
FROM resident_profiles rp
INNER JOIN users u ON u.id = rp.user_id
INNER JOIN organization_memberships m
	ON m.organization_id = rp.organization_id AND m.user_id = rp.user_id
LEFT JOIN stays s
	ON s.organization_id = rp.organization_id
	AND s.resident_profile_id = rp.id
	AND s.status = 'active'
LEFT JOIN properties p ON p.organization_id = s.organization_id AND p.id = s.property_id
LEFT JOIN rooms r ON r.organization_id = s.organization_id AND r.id = s.room_id
LEFT JOIN beds b ON b.organization_id = s.organization_id AND b.id = s.bed_id`;

export async function listResidentProfiles(
	db: D1Database,
	organizationId: string,
	filter: { search?: string; limit: number; offset: number },
): Promise<ResidentProfileRow[]> {
	const pattern = filter.search ? `%${escapeLike(filter.search.toLowerCase())}%` : null;
	const result = await db
		.prepare(
			`${RESIDENT_SELECT}
			WHERE rp.organization_id = ?1
				AND (
					?2 IS NULL
					OR lower(u.full_name) LIKE ?2 ESCAPE '\\'
					OR lower(u.email) LIKE ?2 ESCAPE '\\'
				)
			ORDER BY u.full_name ASC, rp.id ASC
			LIMIT ?3 OFFSET ?4`,
		)
		.bind(organizationId, pattern, filter.limit, filter.offset)
		.all<ResidentProfileRow>();
	return result.results;
}

export async function findResidentProfile(
	db: D1Database,
	organizationId: string,
	residentProfileId: string,
): Promise<ResidentProfileRow | null> {
	return db
		.prepare(
			`${RESIDENT_SELECT}
			WHERE rp.organization_id = ? AND rp.id = ?`,
		)
		.bind(organizationId, residentProfileId)
		.first<ResidentProfileRow>();
}

export async function findResidentProfileByUser(
	db: D1Database,
	organizationId: string,
	userId: string,
): Promise<ResidentProfileRow | null> {
	return db
		.prepare(
			`${RESIDENT_SELECT}
			WHERE rp.organization_id = ? AND rp.user_id = ?`,
		)
		.bind(organizationId, userId)
		.first<ResidentProfileRow>();
}

/**
 * Creates the resident profile for an application approved by this exact
 * review. Runs after the membership insert (FK on organization_memberships).
 */
export function insertResidentProfileForApprovalStatement(
	db: D1Database,
	input: {
		profileId: string;
		organizationId: string;
		applicationId: string;
		reviewerUserId: string;
		reviewedAt: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO resident_profiles (
				id, organization_id, user_id, phone, emergency_contact_name, emergency_contact_phone
			)
			SELECT
				?1, ra.organization_id, ra.user_id, COALESCE(u.phone, ra.phone),
				ra.emergency_contact_name, ra.emergency_contact_phone
			FROM resident_applications ra
			INNER JOIN users u ON u.id = ra.user_id
			WHERE ra.id = ?2
				AND ra.organization_id = ?3
				AND ra.status = 'approved'
				AND ra.reviewed_by_user_id = ?4
				AND ra.reviewed_at = ?5`,
		)
		.bind(
			input.profileId,
			input.applicationId,
			input.organizationId,
			input.reviewerUserId,
			input.reviewedAt,
		);
}

export async function updateResidentProfile(
	db: D1Database,
	organizationId: string,
	residentProfileId: string,
	patch: ResidentProfilePatch,
): Promise<number> {
	const statement = buildPatchStatement(db, {
		table: "resident_profiles",
		columns: RESIDENT_PATCH_COLUMNS,
		patch,
		whereSql: "organization_id = ? AND id = ?",
		whereBinds: [organizationId, residentProfileId],
	});
	if (!statement) {
		return 0;
	}
	const result = await statement.run();
	return result.meta.changes ?? 0;
}
