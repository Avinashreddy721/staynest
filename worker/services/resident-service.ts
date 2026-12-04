import { ForbiddenError, NotFoundError } from "../lib/errors.ts";
import { blankToNull } from "../lib/sql.ts";
import type {
	ResidentProfileListResponse,
	ResidentProfileResponse,
} from "../../shared/types/residents.ts";
import {
	findResidentProfile,
	findResidentProfileByUser,
	listResidentProfiles,
	updateResidentProfile,
	type ResidentProfilePatch,
	type ResidentProfileRow,
} from "../repositories/resident-repository.ts";
import { assertCanViewResidents, type ActiveMembership } from "./authorization-service.ts";

export function toResidentProfileResponse(row: ResidentProfileRow): ResidentProfileResponse {
	return {
		id: row.id,
		organizationId: row.organization_id,
		userId: row.user_id,
		fullName: row.full_name,
		email: row.email,
		phone: row.phone,
		emergencyContactName: row.emergency_contact_name,
		emergencyContactPhone: row.emergency_contact_phone,
		membershipStatus: row.membership_status,
		activeStay:
			row.active_stay_id &&
			row.active_stay_start_date &&
			row.active_property_id &&
			row.active_property_name &&
			row.active_room_id &&
			row.active_room_name &&
			row.active_bed_id &&
			row.active_bed_label
				? {
						stayId: row.active_stay_id,
						startDate: row.active_stay_start_date,
						propertyId: row.active_property_id,
						propertyName: row.active_property_name,
						roomId: row.active_room_id,
						roomName: row.active_room_name,
						bedId: row.active_bed_id,
						bedLabel: row.active_bed_label,
					}
				: null,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

export type ResidentProfileUpdateInput = {
	phone?: string | null;
	emergencyContactName?: string | null;
	emergencyContactPhone?: string | null;
};

function toPatch(input: ResidentProfileUpdateInput): ResidentProfilePatch {
	return {
		phone: blankToNull(input.phone),
		emergencyContactName: blankToNull(input.emergencyContactName),
		emergencyContactPhone: blankToNull(input.emergencyContactPhone),
	};
}

/** owner/admin/staff. */
export async function listResidents(
	db: D1Database,
	membership: ActiveMembership,
	filter: { search?: string; limit: number; offset: number },
): Promise<ResidentProfileListResponse> {
	assertCanViewResidents(membership);
	const rows = await listResidentProfiles(db, membership.organizationId, filter);
	return {
		items: rows.map(toResidentProfileResponse),
		limit: filter.limit,
		offset: filter.offset,
	};
}

/** owner/admin/staff. */
export async function getResident(
	db: D1Database,
	membership: ActiveMembership,
	residentProfileId: string,
): Promise<ResidentProfileResponse> {
	assertCanViewResidents(membership);
	const row = await findResidentProfile(db, membership.organizationId, residentProfileId);
	if (!row) {
		throw new NotFoundError("Resident not found");
	}
	return toResidentProfileResponse(row);
}

/** owner/admin/staff. */
export async function updateResident(
	db: D1Database,
	membership: ActiveMembership,
	residentProfileId: string,
	input: ResidentProfileUpdateInput,
): Promise<ResidentProfileResponse> {
	assertCanViewResidents(membership);
	const existing = await findResidentProfile(db, membership.organizationId, residentProfileId);
	if (!existing) {
		throw new NotFoundError("Resident not found");
	}
	await updateResidentProfile(db, membership.organizationId, residentProfileId, toPatch(input));
	return getResident(db, membership, residentProfileId);
}

/** The caller's own profile. Works for any role that has a profile (residents). */
export async function getMyResidentProfile(
	db: D1Database,
	membership: ActiveMembership,
): Promise<ResidentProfileResponse> {
	const row = await findResidentProfileByUser(db, membership.organizationId, membership.userId);
	if (!row) {
		throw new NotFoundError("Resident profile not found");
	}
	return toResidentProfileResponse(row);
}

/** Residents may edit only contact fields on their own profile. */
export async function updateMyResidentProfile(
	db: D1Database,
	membership: ActiveMembership,
	input: ResidentProfileUpdateInput,
): Promise<ResidentProfileResponse> {
	if (membership.role !== "resident") {
		throw new ForbiddenError("Only residents have a self-service profile");
	}
	const existing = await findResidentProfileByUser(
		db,
		membership.organizationId,
		membership.userId,
	);
	if (!existing) {
		throw new NotFoundError("Resident profile not found");
	}
	await updateResidentProfile(db, membership.organizationId, existing.id, toPatch(input));
	return getMyResidentProfile(db, membership);
}
