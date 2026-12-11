import { ConflictError, NotFoundError } from "../lib/errors.ts";
import { isForeignKeyViolation, isUniqueViolation } from "../lib/sql.ts";
import type { BedListResponse, BedResponse, BedStatus } from "../../shared/types/inventory.ts";
import {
	deleteBed,
	findBed,
	insertBedStatement,
	listBedsForOrganization,
	listBedsForRoom,
	updateBed as updateBedRow,
	type BedPatch,
	type BedRow,
} from "../repositories/bed-repository.ts";
import { findRoom } from "../repositories/room-repository.ts";
import { assertCanManageInventory, type ActiveMembership } from "./authorization-service.ts";
import { assertCanAddBed } from "./subscription-service.ts";

export function toBedResponse(row: BedRow): BedResponse {
	return {
		id: row.id,
		organizationId: row.organization_id,
		roomId: row.room_id,
		roomName: row.room_name,
		propertyId: row.property_id,
		propertyName: row.property_name,
		label: row.label,
		status: row.status,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

/** Statuses a client may set. `occupied` is only ever set by active stays. */
export type BedWritableStatus = "available" | "reserved" | "out_of_service";

export type BedCreateInput = {
	label: string;
	status?: BedWritableStatus;
};

export type BedUpdateInput = Partial<BedCreateInput>;

async function requireBed(
	db: D1Database,
	organizationId: string,
	bedId: string,
): Promise<BedRow> {
	const row = await findBed(db, organizationId, bedId);
	if (!row) {
		throw new NotFoundError("Bed not found");
	}
	return row;
}

export async function listBeds(
	db: D1Database,
	membership: ActiveMembership,
	roomId: string,
): Promise<BedListResponse> {
	assertCanManageInventory(membership);
	const room = await findRoom(db, membership.organizationId, roomId);
	if (!room) {
		throw new NotFoundError("Room not found");
	}
	const rows = await listBedsForRoom(db, membership.organizationId, roomId);
	return { items: rows.map(toBedResponse) };
}

/** Organization-wide bed search, e.g. available beds for a property when assigning a stay. */
export async function searchBeds(
	db: D1Database,
	membership: ActiveMembership,
	filter: { propertyId?: string; status?: BedStatus; limit: number; offset: number },
): Promise<BedListResponse> {
	assertCanManageInventory(membership);
	const rows = await listBedsForOrganization(db, membership.organizationId, filter);
	return { items: rows.map(toBedResponse) };
}

export async function getBed(
	db: D1Database,
	membership: ActiveMembership,
	bedId: string,
): Promise<BedResponse> {
	assertCanManageInventory(membership);
	return toBedResponse(await requireBed(db, membership.organizationId, bedId));
}

export async function createBed(
	db: D1Database,
	membership: ActiveMembership,
	roomId: string,
	input: BedCreateInput,
): Promise<BedResponse> {
	assertCanManageInventory(membership);

	const room = await findRoom(db, membership.organizationId, roomId);
	if (!room) {
		throw new NotFoundError("Room not found");
	}
	await assertCanAddBed(db, membership.organizationId);

	const id = crypto.randomUUID();
	try {
		await insertBedStatement(db, {
			id,
			organizationId: membership.organizationId,
			roomId,
			label: input.label,
			status: input.status ?? "available",
		}).run();
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ConflictError("Bed label is already in use for this room");
		}
		throw error;
	}

	return toBedResponse(await requireBed(db, membership.organizationId, id));
}

export async function updateBed(
	db: D1Database,
	membership: ActiveMembership,
	bedId: string,
	input: BedUpdateInput,
): Promise<BedResponse> {
	assertCanManageInventory(membership);
	const existing = await requireBed(db, membership.organizationId, bedId);

	if (input.status !== undefined && existing.status === "occupied") {
		throw new ConflictError("Bed is occupied. Complete the active stay before changing its status");
	}

	const patch: BedPatch = { label: input.label, status: input.status };
	try {
		const changes = await updateBedRow(db, membership.organizationId, bedId, patch);
		if (changes === 0 && (patch.label !== undefined || patch.status !== undefined)) {
			// The status guard rejected the write: a stay became active after the read above.
			throw new ConflictError("Bed is occupied. Complete the active stay before changing its status");
		}
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ConflictError("Bed label is already in use for this room");
		}
		throw error;
	}

	return toBedResponse(await requireBed(db, membership.organizationId, bedId));
}

export async function removeBed(
	db: D1Database,
	membership: ActiveMembership,
	bedId: string,
): Promise<{ message: string }> {
	assertCanManageInventory(membership);
	await requireBed(db, membership.organizationId, bedId);

	try {
		const changes = await deleteBed(db, membership.organizationId, bedId);
		if (changes === 0) {
			throw new NotFoundError("Bed not found");
		}
	} catch (error) {
		if (isForeignKeyViolation(error)) {
			throw new ConflictError("Bed has stay history. Mark it out of service instead.");
		}
		throw error;
	}

	return { message: "Bed deleted" };
}
