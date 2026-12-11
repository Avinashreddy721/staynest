import { ConflictError, NotFoundError, ValidationAppError } from "../lib/errors.ts";
import {
	blankToNull,
	isForeignKeyViolation,
	isTriggerAbort,
	isUniqueViolation,
} from "../lib/sql.ts";
import type { RoomListResponse, RoomResponse } from "../../shared/types/inventory.ts";
import { findProperty } from "../repositories/property-repository.ts";
import {
	deleteRoom,
	findRoom,
	insertRoomStatement,
	listRoomsForProperty,
	updateRoom as updateRoomRow,
	type RoomPatch,
	type RoomRow,
} from "../repositories/room-repository.ts";
import { assertCanManageInventory, type ActiveMembership } from "./authorization-service.ts";

export function toRoomResponse(row: RoomRow): RoomResponse {
	return {
		id: row.id,
		organizationId: row.organization_id,
		propertyId: row.property_id,
		name: row.name,
		code: row.code,
		floorLabel: row.floor_label,
		accommodationGender: row.accommodation_gender,
		status: row.status,
		monthlyRentMinor: row.monthly_rent_minor,
		securityDepositMinor: row.security_deposit_minor,
		bedCount: row.bed_count,
		availableBedCount: row.available_bed_count,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

export type RoomCreateInput = {
	name: string;
	code: string;
	floorLabel?: string | null;
	/** Optional for single-gender properties; required for segregated properties. */
	accommodationGender?: "men" | "women";
	status?: "active" | "maintenance" | "inactive";
	/** Monthly rent in minor units (paise). Null/omitted means not priced yet. */
	monthlyRentMinor?: number | null;
	securityDepositMinor?: number | null;
};

export type RoomUpdateInput = Partial<RoomCreateInput>;

const ROOM_GENDER_MESSAGE = "Room gender must match a single-gender property";

function mapWriteError(error: unknown): never {
	if (isUniqueViolation(error)) {
		throw new ConflictError("Room code is already in use for this property");
	}
	if (isTriggerAbort(error, "room gender must match a single-gender property")) {
		throw new ConflictError(ROOM_GENDER_MESSAGE);
	}
	throw error;
}

async function requireRoom(
	db: D1Database,
	organizationId: string,
	roomId: string,
): Promise<RoomRow> {
	const row = await findRoom(db, organizationId, roomId);
	if (!row) {
		throw new NotFoundError("Room not found");
	}
	return row;
}

export async function listRooms(
	db: D1Database,
	membership: ActiveMembership,
	propertyId: string,
): Promise<RoomListResponse> {
	assertCanManageInventory(membership);
	const property = await findProperty(db, membership.organizationId, propertyId);
	if (!property) {
		throw new NotFoundError("Property not found");
	}
	const rows = await listRoomsForProperty(db, membership.organizationId, propertyId);
	return { items: rows.map(toRoomResponse) };
}

export async function getRoom(
	db: D1Database,
	membership: ActiveMembership,
	roomId: string,
): Promise<RoomResponse> {
	assertCanManageInventory(membership);
	return toRoomResponse(await requireRoom(db, membership.organizationId, roomId));
}

export async function createRoom(
	db: D1Database,
	membership: ActiveMembership,
	propertyId: string,
	input: RoomCreateInput,
): Promise<RoomResponse> {
	assertCanManageInventory(membership);

	const property = await findProperty(db, membership.organizationId, propertyId);
	if (!property) {
		throw new NotFoundError("Property not found");
	}

	let gender: "men" | "women";
	if (property.accommodation_gender === "segregated") {
		if (!input.accommodationGender) {
			throw new ValidationAppError("accommodationGender is required for segregated properties");
		}
		gender = input.accommodationGender;
	} else {
		gender = property.accommodation_gender;
		if (input.accommodationGender && input.accommodationGender !== gender) {
			throw new ValidationAppError(ROOM_GENDER_MESSAGE);
		}
	}

	const id = crypto.randomUUID();
	try {
		await insertRoomStatement(db, {
			id,
			organizationId: membership.organizationId,
			propertyId,
			name: input.name.trim(),
			code: input.code,
			floorLabel: blankToNull(input.floorLabel) ?? null,
			accommodationGender: gender,
			status: input.status ?? "active",
			monthlyRentMinor: input.monthlyRentMinor ?? null,
			securityDepositMinor: input.securityDepositMinor ?? null,
		}).run();
	} catch (error) {
		mapWriteError(error);
	}

	return toRoomResponse(await requireRoom(db, membership.organizationId, id));
}

export async function updateRoom(
	db: D1Database,
	membership: ActiveMembership,
	roomId: string,
	input: RoomUpdateInput,
): Promise<RoomResponse> {
	assertCanManageInventory(membership);
	await requireRoom(db, membership.organizationId, roomId);

	const patch: RoomPatch = {
		name: input.name?.trim(),
		code: input.code,
		floorLabel: blankToNull(input.floorLabel),
		accommodationGender: input.accommodationGender,
		status: input.status,
		monthlyRentMinor: input.monthlyRentMinor,
		securityDepositMinor: input.securityDepositMinor,
	};

	try {
		await updateRoomRow(db, membership.organizationId, roomId, patch);
	} catch (error) {
		mapWriteError(error);
	}

	return toRoomResponse(await requireRoom(db, membership.organizationId, roomId));
}

export async function removeRoom(
	db: D1Database,
	membership: ActiveMembership,
	roomId: string,
): Promise<{ message: string }> {
	assertCanManageInventory(membership);
	await requireRoom(db, membership.organizationId, roomId);

	try {
		const changes = await deleteRoom(db, membership.organizationId, roomId);
		if (changes === 0) {
			throw new NotFoundError("Room not found");
		}
	} catch (error) {
		if (isForeignKeyViolation(error)) {
			throw new ConflictError(
				"Room still has beds or stays. Remove its beds or mark it inactive instead.",
			);
		}
		throw error;
	}

	return { message: "Room deleted" };
}
