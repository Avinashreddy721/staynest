export type StayStatus = "planned" | "active" | "completed" | "cancelled";

export type StayRow = {
	id: string;
	organization_id: string;
	resident_profile_id: string;
	property_id: string;
	room_id: string;
	bed_id: string;
	start_date: string;
	end_date: string | null;
	status: StayStatus;
	created_at: string;
	updated_at: string;
	resident_user_id: string;
	resident_name: string;
	resident_email: string;
	property_name: string;
	room_name: string;
	bed_label: string;
};

const STAY_SELECT = `SELECT
	s.id, s.organization_id, s.resident_profile_id, s.property_id, s.room_id, s.bed_id,
	s.start_date, s.end_date, s.status, s.created_at, s.updated_at,
	rp.user_id AS resident_user_id,
	u.full_name AS resident_name,
	u.email AS resident_email,
	p.name AS property_name,
	r.name AS room_name,
	b.label AS bed_label
FROM stays s
INNER JOIN resident_profiles rp
	ON rp.organization_id = s.organization_id AND rp.id = s.resident_profile_id
INNER JOIN users u ON u.id = rp.user_id
INNER JOIN properties p ON p.organization_id = s.organization_id AND p.id = s.property_id
INNER JOIN rooms r ON r.organization_id = s.organization_id AND r.id = s.room_id
INNER JOIN beds b ON b.organization_id = s.organization_id AND b.id = s.bed_id`;

export async function listStays(
	db: D1Database,
	organizationId: string,
	filter: {
		status?: StayStatus;
		propertyId?: string;
		residentProfileId?: string;
		limit: number;
		offset: number;
	},
): Promise<StayRow[]> {
	const result = await db
		.prepare(
			`${STAY_SELECT}
			WHERE s.organization_id = ?1
				AND (?2 IS NULL OR s.status = ?2)
				AND (?3 IS NULL OR s.property_id = ?3)
				AND (?4 IS NULL OR s.resident_profile_id = ?4)
			ORDER BY s.start_date DESC, s.created_at DESC, s.id ASC
			LIMIT ?5 OFFSET ?6`,
		)
		.bind(
			organizationId,
			filter.status ?? null,
			filter.propertyId ?? null,
			filter.residentProfileId ?? null,
			filter.limit,
			filter.offset,
		)
		.all<StayRow>();
	return result.results;
}

export async function listStaysForUser(
	db: D1Database,
	organizationId: string,
	userId: string,
): Promise<StayRow[]> {
	const result = await db
		.prepare(
			`${STAY_SELECT}
			WHERE s.organization_id = ? AND rp.user_id = ?
			ORDER BY s.start_date DESC, s.created_at DESC, s.id ASC`,
		)
		.bind(organizationId, userId)
		.all<StayRow>();
	return result.results;
}

export async function findStay(
	db: D1Database,
	organizationId: string,
	stayId: string,
): Promise<StayRow | null> {
	return db
		.prepare(
			`${STAY_SELECT}
			WHERE s.organization_id = ? AND s.id = ?`,
		)
		.bind(organizationId, stayId)
		.first<StayRow>();
}

export async function findActiveStayForResident(
	db: D1Database,
	organizationId: string,
	residentProfileId: string,
): Promise<StayRow | null> {
	return db
		.prepare(
			`${STAY_SELECT}
			WHERE s.organization_id = ? AND s.resident_profile_id = ? AND s.status = 'active'`,
		)
		.bind(organizationId, residentProfileId)
		.first<StayRow>();
}

export async function findActiveStayForBed(
	db: D1Database,
	organizationId: string,
	bedId: string,
): Promise<StayRow | null> {
	return db
		.prepare(
			`${STAY_SELECT}
			WHERE s.organization_id = ? AND s.bed_id = ? AND s.status = 'active'`,
		)
		.bind(organizationId, bedId)
		.first<StayRow>();
}

/** Next upcoming planned stay (earliest start date) for a resident, if any. */
export async function findNextPlannedStayForResident(
	db: D1Database,
	organizationId: string,
	residentProfileId: string,
): Promise<StayRow | null> {
	return db
		.prepare(
			`${STAY_SELECT}
			WHERE s.organization_id = ? AND s.resident_profile_id = ? AND s.status = 'planned'
			ORDER BY s.start_date ASC, s.id ASC
			LIMIT 1`,
		)
		.bind(organizationId, residentProfileId)
		.first<StayRow>();
}

/**
 * Guarded stay insert. The hierarchy (bed -> room -> property) is derived from
 * the bed row itself, so a stay can never reference a room/property that does
 * not own the bed. Inserts zero rows (check `meta.changes`) when:
 * - the resident profile or bed is not in this organization,
 * - the room or property is not active,
 * - the bed is out_of_service,
 * - for status 'active': the bed is not available/reserved, or the bed or
 *   resident already has an active stay.
 */
export function insertStayStatement(
	db: D1Database,
	input: {
		id: string;
		organizationId: string;
		residentProfileId: string;
		bedId: string;
		startDate: string;
		status: "planned" | "active";
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO stays (
				id, organization_id, resident_profile_id, property_id, room_id, bed_id,
				start_date, end_date, status
			)
			SELECT
				?1, b.organization_id, rp.id, r.property_id, b.room_id, b.id,
				?2, NULL, ?3
			FROM beds b
			INNER JOIN rooms r ON r.organization_id = b.organization_id AND r.id = b.room_id
			INNER JOIN properties p ON p.organization_id = r.organization_id AND p.id = r.property_id
			INNER JOIN resident_profiles rp
				ON rp.organization_id = b.organization_id AND rp.id = ?4
			WHERE b.organization_id = ?5
				AND b.id = ?6
				AND r.status = 'active'
				AND p.status = 'active'
				AND (
					(?3 = 'planned' AND b.status <> 'out_of_service')
					OR (
						?3 = 'active'
						AND b.status IN ('available', 'reserved')
						AND NOT EXISTS (
							SELECT 1 FROM stays a
							WHERE a.status = 'active'
								AND (a.bed_id = b.id OR a.resident_profile_id = rp.id)
						)
					)
				)`,
		)
		.bind(
			input.id,
			input.startDate,
			input.status,
			input.residentProfileId,
			input.organizationId,
			input.bedId,
		);
}

/** Marks the stay's bed occupied, but only if this stay is now the active stay on it. */
export function markBedOccupiedForStayStatement(
	db: D1Database,
	input: { organizationId: string; stayId: string },
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE beds
			SET status = 'occupied'
			WHERE organization_id = ?1
				AND status IN ('available', 'reserved')
				AND id = (
					SELECT s.bed_id FROM stays s
					WHERE s.organization_id = ?1 AND s.id = ?2 AND s.status = 'active'
				)`,
		)
		.bind(input.organizationId, input.stayId);
}

/** planned -> active, with the same bed/resident guards as an active insert. */
export function activatePlannedStayStatement(
	db: D1Database,
	input: { organizationId: string; stayId: string },
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE stays
			SET status = 'active'
			WHERE organization_id = ?1
				AND id = ?2
				AND status = 'planned'
				AND EXISTS (
					SELECT 1
					FROM beds b
					INNER JOIN rooms r ON r.organization_id = b.organization_id AND r.id = b.room_id
					INNER JOIN properties p
						ON p.organization_id = r.organization_id AND p.id = r.property_id
					WHERE b.organization_id = stays.organization_id
						AND b.id = stays.bed_id
						AND b.status IN ('available', 'reserved')
						AND r.status = 'active'
						AND p.status = 'active'
				)
				AND NOT EXISTS (
					SELECT 1 FROM stays a
					WHERE a.status = 'active'
						AND a.id <> stays.id
						AND (a.bed_id = stays.bed_id OR a.resident_profile_id = stays.resident_profile_id)
				)`,
		)
		.bind(input.organizationId, input.stayId);
}

/** active -> completed with an end date on or after the start date. */
export function completeStayStatement(
	db: D1Database,
	input: { organizationId: string; stayId: string; endDate: string },
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE stays
			SET status = 'completed', end_date = ?3
			WHERE organization_id = ?1
				AND id = ?2
				AND status = 'active'
				AND ?3 >= start_date`,
		)
		.bind(input.organizationId, input.stayId, input.endDate);
}

/**
 * Frees the bed of a stay completed by this exact call. Never touches
 * out_of_service beds, and never frees a bed another active stay has taken.
 */
export function markBedAvailableAfterCompletionStatement(
	db: D1Database,
	input: { organizationId: string; stayId: string; endDate: string },
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE beds
			SET status = 'available'
			WHERE organization_id = ?1
				AND status <> 'out_of_service'
				AND id = (
					SELECT s.bed_id FROM stays s
					WHERE s.organization_id = ?1
						AND s.id = ?2
						AND s.status = 'completed'
						AND s.end_date = ?3
				)
				AND NOT EXISTS (
					SELECT 1 FROM stays a
					WHERE a.organization_id = ?1
						AND a.bed_id = beds.id
						AND a.status = 'active'
				)`,
		)
		.bind(input.organizationId, input.stayId, input.endDate);
}

/**
 * Holds a bed for an approved applicant: available -> reserved, but only while
 * this planned stay is the reason (the stay must exist and be planned). Used by
 * the approval flow; a plain planned stay created elsewhere leaves the bed alone.
 */
export function reserveBedForPlannedStayStatement(
	db: D1Database,
	input: { organizationId: string; stayId: string },
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE beds
			SET status = 'reserved'
			WHERE organization_id = ?1
				AND status = 'available'
				AND id = (
					SELECT s.bed_id FROM stays s
					WHERE s.organization_id = ?1 AND s.id = ?2 AND s.status = 'planned'
				)`,
		)
		.bind(input.organizationId, input.stayId);
}

/**
 * After a planned stay is cancelled, frees a bed it was holding, unless another
 * planned or active stay still needs the bed. Never touches other bed statuses.
 */
export function releaseBedAfterCancelStatement(
	db: D1Database,
	input: { organizationId: string; stayId: string },
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE beds
			SET status = 'available'
			WHERE organization_id = ?1
				AND status = 'reserved'
				AND id = (
					SELECT s.bed_id FROM stays s
					WHERE s.organization_id = ?1 AND s.id = ?2 AND s.status = 'cancelled'
				)
				AND NOT EXISTS (
					SELECT 1 FROM stays o
					WHERE o.organization_id = ?1
						AND o.bed_id = beds.id
						AND o.status IN ('planned', 'active')
				)`,
		)
		.bind(input.organizationId, input.stayId);
}

/** planned -> cancelled. Active stays must be completed instead. */
export function cancelPlannedStayStatement(
	db: D1Database,
	input: { organizationId: string; stayId: string },
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE stays
			SET status = 'cancelled'
			WHERE organization_id = ? AND id = ? AND status = 'planned'`,
		)
		.bind(input.organizationId, input.stayId);
}
