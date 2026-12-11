import { isValidIsoDate, todayIsoDate } from "../lib/dates.ts";
import { ConflictError, NotFoundError, ValidationAppError } from "../lib/errors.ts";
import { changesOf, isUniqueViolation } from "../lib/sql.ts";
import type {
	MyStayListResponse,
	StayListResponse,
	StayResponse,
	StayStatus,
} from "../../shared/types/stays.ts";
import { findBed, type BedRow } from "../repositories/bed-repository.ts";
import {
	findResidentProfile,
	type ResidentProfileRow,
} from "../repositories/resident-repository.ts";
import {
	activatePlannedStayStatement,
	cancelPlannedStayStatement,
	completeStayStatement,
	findActiveStayForBed,
	findActiveStayForResident,
	findStay,
	insertStayStatement,
	listStays as listStayRows,
	listStaysForUser,
	markBedAvailableAfterCompletionStatement,
	markBedOccupiedForStayStatement,
	releaseBedAfterCancelStatement,
	reserveBedForPlannedStayStatement,
	type StayRow,
} from "../repositories/stay-repository.ts";
import { assertCanAssignStays, type ActiveMembership } from "./authorization-service.ts";

export function toStayResponse(row: StayRow): StayResponse {
	return {
		id: row.id,
		organizationId: row.organization_id,
		residentProfileId: row.resident_profile_id,
		residentUserId: row.resident_user_id,
		residentName: row.resident_name,
		residentEmail: row.resident_email,
		propertyId: row.property_id,
		propertyName: row.property_name,
		roomId: row.room_id,
		roomName: row.room_name,
		bedId: row.bed_id,
		bedLabel: row.bed_label,
		startDate: row.start_date,
		endDate: row.end_date,
		status: row.status,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

async function requireStay(
	db: D1Database,
	organizationId: string,
	stayId: string,
): Promise<StayRow> {
	const row = await findStay(db, organizationId, stayId);
	if (!row) {
		throw new NotFoundError("Stay not found");
	}
	return row;
}

/** owner/admin/staff. */
export async function listStays(
	db: D1Database,
	membership: ActiveMembership,
	filter: {
		status?: StayStatus;
		propertyId?: string;
		residentProfileId?: string;
		limit: number;
		offset: number;
	},
): Promise<StayListResponse> {
	assertCanAssignStays(membership);
	const rows = await listStayRows(db, membership.organizationId, filter);
	return { items: rows.map(toStayResponse), limit: filter.limit, offset: filter.offset };
}

/** The caller's own stays. Any active member; rows are filtered by the caller's user id. */
export async function listMyStays(
	db: D1Database,
	membership: ActiveMembership,
): Promise<MyStayListResponse> {
	const rows = await listStaysForUser(db, membership.organizationId, membership.userId);
	return { items: rows.map(toStayResponse) };
}

/**
 * Staff roles may read any stay in the organization. Residents may only read a
 * stay on their own profile; any other stay looks like it does not exist.
 */
export async function getStay(
	db: D1Database,
	membership: ActiveMembership,
	stayId: string,
): Promise<StayResponse> {
	const row = await requireStay(db, membership.organizationId, stayId);
	if (membership.role === "resident" && row.resident_user_id !== membership.userId) {
		throw new NotFoundError("Stay not found");
	}
	return toStayResponse(row);
}

type AssignmentTarget = {
	profile: ResidentProfileRow;
	bed: BedRow;
};

/**
 * Validates the resident -> bed -> room -> property hierarchy for an
 * assignment. Used before the guarded write and again to explain a race loss.
 */
async function validateAssignment(
	db: D1Database,
	organizationId: string,
	residentProfileId: string,
	bedId: string,
	status: "planned" | "active",
): Promise<AssignmentTarget> {
	const profile = await findResidentProfile(db, organizationId, residentProfileId);
	if (!profile) {
		throw new NotFoundError("Resident not found");
	}
	if (profile.membership_status !== "active") {
		throw new ConflictError("Resident membership is suspended");
	}

	const bed = await findBed(db, organizationId, bedId);
	if (!bed) {
		throw new NotFoundError("Bed not found");
	}
	if (bed.status === "out_of_service") {
		throw new ConflictError("Bed is out of service");
	}
	if (bed.property_status !== "active") {
		throw new ConflictError("Property is not active");
	}
	if (bed.room_status !== "active") {
		throw new ConflictError("Room is not active");
	}

	if (status === "active") {
		if (bed.status === "occupied" || (await findActiveStayForBed(db, organizationId, bedId))) {
			throw new ConflictError("Bed is already occupied");
		}
		if (await findActiveStayForResident(db, organizationId, residentProfileId)) {
			throw new ConflictError("Resident already has an active stay");
		}
	}

	return { profile, bed };
}

export type StayCreateInput = {
	residentProfileId: string;
	bedId: string;
	/** YYYY-MM-DD */
	startDate: string;
	/** `active` assigns the bed now; `planned` records a future stay without touching the bed. */
	status?: "planned" | "active";
	/**
	 * For `planned` stays only: also mark the bed `reserved` so nobody else is
	 * offered it. Used when an application is approved with a bed.
	 */
	reserveBed?: boolean;
};

/**
 * owner/admin/staff. For `active` the stay insert and the bed -> occupied
 * update run in one D1 batch. Both statements are guarded, so if the insert
 * loses a race (changes = 0) the bed update is a no-op and nothing is half
 * applied. Room and property come from the bed, never from the client.
 */
export async function createStay(
	db: D1Database,
	membership: ActiveMembership,
	input: StayCreateInput,
): Promise<StayResponse> {
	assertCanAssignStays(membership);

	if (!isValidIsoDate(input.startDate)) {
		throw new ValidationAppError("startDate must be a valid YYYY-MM-DD date");
	}

	const status = input.status ?? "active";
	const organizationId = membership.organizationId;
	await validateAssignment(db, organizationId, input.residentProfileId, input.bedId, status);

	const stayId = crypto.randomUUID();
	const statements = [
		insertStayStatement(db, {
			id: stayId,
			organizationId,
			residentProfileId: input.residentProfileId,
			bedId: input.bedId,
			startDate: input.startDate,
			status,
		}),
	];
	if (status === "active") {
		statements.push(markBedOccupiedForStayStatement(db, { organizationId, stayId }));
	} else if (input.reserveBed) {
		statements.push(reserveBedForPlannedStayStatement(db, { organizationId, stayId }));
	}

	let results: D1Result[];
	try {
		results = await db.batch(statements);
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ConflictError("Bed or resident already has an active stay");
		}
		throw error;
	}

	if (changesOf(results[0]) === 0) {
		// Lost a race (or state changed since validation). Report the precise reason.
		await validateAssignment(db, organizationId, input.residentProfileId, input.bedId, status);
		throw new ConflictError("Stay could not be created. Reload and try again");
	}

	return toStayResponse(await requireStay(db, organizationId, stayId));
}

/** owner/admin/staff. planned -> active and bed -> occupied in one batch. */
export async function activateStay(
	db: D1Database,
	membership: ActiveMembership,
	stayId: string,
): Promise<StayResponse> {
	assertCanAssignStays(membership);
	const organizationId = membership.organizationId;
	const existing = await requireStay(db, organizationId, stayId);
	if (existing.status !== "planned") {
		throw new ConflictError(`Only planned stays can be activated (stay is ${existing.status})`);
	}
	await validateAssignment(db, organizationId, existing.resident_profile_id, existing.bed_id, "active");

	let results: D1Result[];
	try {
		results = await db.batch([
			activatePlannedStayStatement(db, { organizationId, stayId }),
			markBedOccupiedForStayStatement(db, { organizationId, stayId }),
		]);
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ConflictError("Bed or resident already has an active stay");
		}
		throw error;
	}

	if (changesOf(results[0]) === 0) {
		await validateAssignment(db, organizationId, existing.resident_profile_id, existing.bed_id, "active");
		throw new ConflictError("Stay could not be activated. Reload and try again");
	}

	return toStayResponse(await requireStay(db, organizationId, stayId));
}

/**
 * owner/admin/staff. active -> completed and bed -> available in one batch.
 * The bed update never touches out_of_service beds and never frees a bed that
 * has another active stay.
 */
export async function completeStay(
	db: D1Database,
	membership: ActiveMembership,
	stayId: string,
	input: { endDate?: string },
): Promise<StayResponse> {
	assertCanAssignStays(membership);
	const organizationId = membership.organizationId;
	const existing = await requireStay(db, organizationId, stayId);
	if (existing.status !== "active") {
		throw new ConflictError(`Only active stays can be completed (stay is ${existing.status})`);
	}

	const endDate = input.endDate ?? todayIsoDate();
	if (!isValidIsoDate(endDate)) {
		throw new ValidationAppError("endDate must be a valid YYYY-MM-DD date");
	}
	if (endDate < existing.start_date) {
		throw new ValidationAppError("endDate cannot be before the stay start date");
	}

	const results = await db.batch([
		completeStayStatement(db, { organizationId, stayId, endDate }),
		markBedAvailableAfterCompletionStatement(db, { organizationId, stayId, endDate }),
	]);

	if (changesOf(results[0]) === 0) {
		const latest = await requireStay(db, organizationId, stayId);
		throw new ConflictError(`Only active stays can be completed (stay is ${latest.status})`);
	}

	return toStayResponse(await requireStay(db, organizationId, stayId));
}

/** owner/admin/staff. Only planned stays can be cancelled; active stays must be completed. */
export async function cancelStay(
	db: D1Database,
	membership: ActiveMembership,
	stayId: string,
): Promise<StayResponse> {
	assertCanAssignStays(membership);
	const organizationId = membership.organizationId;
	const existing = await requireStay(db, organizationId, stayId);
	if (existing.status !== "planned") {
		throw new ConflictError(
			existing.status === "active"
				? "Active stays must be completed, not cancelled"
				: `Only planned stays can be cancelled (stay is ${existing.status})`,
		);
	}

	const results = await db.batch([
		cancelPlannedStayStatement(db, { organizationId, stayId }),
		releaseBedAfterCancelStatement(db, { organizationId, stayId }),
	]);
	if (changesOf(results[0]) === 0) {
		const latest = await requireStay(db, organizationId, stayId);
		throw new ConflictError(`Only planned stays can be cancelled (stay is ${latest.status})`);
	}

	return toStayResponse(await requireStay(db, organizationId, stayId));
}
