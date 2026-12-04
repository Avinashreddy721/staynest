import { buildPatchStatement } from "../lib/sql.ts";

export type BedStatus = "available" | "occupied" | "reserved" | "out_of_service";

export type BedRow = {
	id: string;
	organization_id: string;
	room_id: string;
	property_id: string;
	room_status: "active" | "maintenance" | "inactive";
	property_status: "active" | "inactive";
	room_name: string;
	property_name: string;
	label: string;
	status: BedStatus;
	created_at: string;
	updated_at: string;
};

export type BedPatch = {
	label?: string;
	/** Occupied is managed by stays only. */
	status?: "available" | "reserved" | "out_of_service";
};

const BED_PATCH_COLUMNS = {
	label: "label",
	status: "status",
} as const;

const BED_SELECT = `SELECT
	b.id, b.organization_id, b.room_id, r.property_id,
	r.name AS room_name, p.name AS property_name,
	r.status AS room_status, p.status AS property_status,
	b.label, b.status, b.created_at, b.updated_at
FROM beds b
INNER JOIN rooms r ON r.organization_id = b.organization_id AND r.id = b.room_id
INNER JOIN properties p ON p.organization_id = r.organization_id AND p.id = r.property_id`;

export async function listBedsForRoom(
	db: D1Database,
	organizationId: string,
	roomId: string,
): Promise<BedRow[]> {
	const result = await db
		.prepare(
			`${BED_SELECT}
			WHERE b.organization_id = ? AND b.room_id = ?
			ORDER BY b.label ASC, b.id ASC`,
		)
		.bind(organizationId, roomId)
		.all<BedRow>();
	return result.results;
}

export async function listBedsForOrganization(
	db: D1Database,
	organizationId: string,
	filter: { propertyId?: string; status?: BedStatus; limit: number; offset: number },
): Promise<BedRow[]> {
	const result = await db
		.prepare(
			`${BED_SELECT}
			WHERE b.organization_id = ?1
				AND (?2 IS NULL OR r.property_id = ?2)
				AND (?3 IS NULL OR b.status = ?3)
			ORDER BY p.name ASC, r.code ASC, b.label ASC, b.id ASC
			LIMIT ?4 OFFSET ?5`,
		)
		.bind(
			organizationId,
			filter.propertyId ?? null,
			filter.status ?? null,
			filter.limit,
			filter.offset,
		)
		.all<BedRow>();
	return result.results;
}

export async function findBed(
	db: D1Database,
	organizationId: string,
	bedId: string,
): Promise<BedRow | null> {
	return db
		.prepare(
			`${BED_SELECT}
			WHERE b.organization_id = ? AND b.id = ?`,
		)
		.bind(organizationId, bedId)
		.first<BedRow>();
}

export function insertBedStatement(
	db: D1Database,
	input: {
		id: string;
		organizationId: string;
		roomId: string;
		label: string;
		status: "available" | "reserved" | "out_of_service";
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO beds (id, organization_id, room_id, label, status)
			VALUES (?, ?, ?, ?, ?)`,
		)
		.bind(input.id, input.organizationId, input.roomId, input.label, input.status);
}

/**
 * Updates label/status. When a status change is requested the row is only
 * updated while the bed is not occupied and has no active stay, so stays remain
 * the single source of truth for occupancy.
 */
export async function updateBed(
	db: D1Database,
	organizationId: string,
	bedId: string,
	patch: BedPatch,
): Promise<number> {
	const guardActiveStay =
		patch.status !== undefined
			? ` AND status <> 'occupied'
				AND NOT EXISTS (
					SELECT 1 FROM stays s
					WHERE s.organization_id = beds.organization_id
						AND s.bed_id = beds.id
						AND s.status = 'active'
				)`
			: "";

	const statement = buildPatchStatement(db, {
		table: "beds",
		columns: BED_PATCH_COLUMNS,
		patch,
		whereSql: `organization_id = ? AND id = ?${guardActiveStay}`,
		whereBinds: [organizationId, bedId],
	});
	if (!statement) {
		return 0;
	}
	const result = await statement.run();
	return result.meta.changes ?? 0;
}

export async function deleteBed(
	db: D1Database,
	organizationId: string,
	bedId: string,
): Promise<number> {
	const result = await db
		.prepare("DELETE FROM beds WHERE organization_id = ? AND id = ?")
		.bind(organizationId, bedId)
		.run();
	return result.meta.changes ?? 0;
}
