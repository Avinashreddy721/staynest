import { buildPatchStatement } from "../lib/sql.ts";

export type RoomRow = {
	id: string;
	organization_id: string;
	property_id: string;
	name: string;
	code: string;
	floor_label: string | null;
	accommodation_gender: "men" | "women";
	status: "active" | "maintenance" | "inactive";
	monthly_rent_minor: number | null;
	security_deposit_minor: number | null;
	bed_count: number;
	available_bed_count: number;
	created_at: string;
	updated_at: string;
};

export type RoomPatch = {
	name?: string;
	code?: string;
	floorLabel?: string | null;
	accommodationGender?: "men" | "women";
	status?: "active" | "maintenance" | "inactive";
	monthlyRentMinor?: number | null;
	securityDepositMinor?: number | null;
};

const ROOM_PATCH_COLUMNS = {
	name: "name",
	code: "code",
	floorLabel: "floor_label",
	accommodationGender: "accommodation_gender",
	status: "status",
	monthlyRentMinor: "monthly_rent_minor",
	securityDepositMinor: "security_deposit_minor",
} as const;

const ROOM_SELECT = `SELECT
	r.id, r.organization_id, r.property_id, r.name, r.code, r.floor_label,
	r.accommodation_gender, r.status, r.monthly_rent_minor, r.security_deposit_minor,
	r.created_at, r.updated_at,
	(
		SELECT COUNT(*) FROM beds b
		WHERE b.organization_id = r.organization_id AND b.room_id = r.id
	) AS bed_count,
	(
		SELECT COUNT(*) FROM beds b2
		WHERE b2.organization_id = r.organization_id
			AND b2.room_id = r.id
			AND b2.status = 'available'
	) AS available_bed_count
FROM rooms r`;

export async function listRoomsForProperty(
	db: D1Database,
	organizationId: string,
	propertyId: string,
): Promise<RoomRow[]> {
	const result = await db
		.prepare(
			`${ROOM_SELECT}
			WHERE r.organization_id = ? AND r.property_id = ?
			ORDER BY r.code ASC, r.id ASC`,
		)
		.bind(organizationId, propertyId)
		.all<RoomRow>();
	return result.results;
}

export async function findRoom(
	db: D1Database,
	organizationId: string,
	roomId: string,
): Promise<RoomRow | null> {
	return db
		.prepare(
			`${ROOM_SELECT}
			WHERE r.organization_id = ? AND r.id = ?`,
		)
		.bind(organizationId, roomId)
		.first<RoomRow>();
}

export function insertRoomStatement(
	db: D1Database,
	input: {
		id: string;
		organizationId: string;
		propertyId: string;
		name: string;
		code: string;
		floorLabel: string | null;
		accommodationGender: "men" | "women";
		status: "active" | "maintenance" | "inactive";
		monthlyRentMinor: number | null;
		securityDepositMinor: number | null;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO rooms (
				id, organization_id, property_id, name, code, floor_label,
				accommodation_gender, status, monthly_rent_minor, security_deposit_minor
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			input.id,
			input.organizationId,
			input.propertyId,
			input.name,
			input.code,
			input.floorLabel,
			input.accommodationGender,
			input.status,
			input.monthlyRentMinor,
			input.securityDepositMinor,
		);
}

export async function updateRoom(
	db: D1Database,
	organizationId: string,
	roomId: string,
	patch: RoomPatch,
): Promise<number> {
	const statement = buildPatchStatement(db, {
		table: "rooms",
		columns: ROOM_PATCH_COLUMNS,
		patch,
		whereSql: "organization_id = ? AND id = ?",
		whereBinds: [organizationId, roomId],
	});
	if (!statement) {
		return 0;
	}
	const result = await statement.run();
	return result.meta.changes ?? 0;
}

export async function deleteRoom(
	db: D1Database,
	organizationId: string,
	roomId: string,
): Promise<number> {
	const result = await db
		.prepare("DELETE FROM rooms WHERE organization_id = ? AND id = ?")
		.bind(organizationId, roomId)
		.run();
	return result.meta.changes ?? 0;
}
