import { ConflictError, NotFoundError } from "../lib/errors.ts";
import {
	blankToNull,
	boolToInt,
	intToBool,
	isForeignKeyViolation,
	isTriggerAbort,
	isUniqueViolation,
} from "../lib/sql.ts";
import type { PropertyListResponse, PropertyResponse } from "../../shared/types/inventory.ts";
import {
	deleteProperty,
	findProperty,
	insertPropertyStatement,
	listProperties as listPropertyRows,
	updateProperty as updatePropertyRow,
	type PropertyPatch,
	type PropertyRow,
} from "../repositories/property-repository.ts";
import { assertCanManageInventory, type ActiveMembership } from "./authorization-service.ts";
import { assertCanAddProperty } from "./subscription-service.ts";

export function toPropertyResponse(row: PropertyRow): PropertyResponse {
	return {
		id: row.id,
		organizationId: row.organization_id,
		name: row.name,
		code: row.code,
		accommodationGender: row.accommodation_gender,
		addressLine: row.address_line,
		city: row.city,
		region: row.region,
		postalCode: row.postal_code,
		countryCode: row.country_code,
		status: row.status,
		foodIncluded: intToBool(row.food_included),
		contactPhone: row.contact_phone,
		roomCount: row.room_count,
		bedCount: row.bed_count,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

export type PropertyCreateInput = {
	name: string;
	code: string;
	accommodationGender: "men" | "women" | "segregated";
	addressLine?: string | null;
	city?: string | null;
	region?: string | null;
	postalCode?: string | null;
	countryCode?: string | null;
	status?: "active" | "inactive";
	foodIncluded?: boolean;
	contactPhone?: string | null;
};

export type PropertyUpdateInput = Partial<PropertyCreateInput>;

async function requireProperty(
	db: D1Database,
	organizationId: string,
	propertyId: string,
): Promise<PropertyRow> {
	const row = await findProperty(db, organizationId, propertyId);
	if (!row) {
		throw new NotFoundError("Property not found");
	}
	return row;
}

/** owner/admin/staff. Residents have no property management access. */
export async function listProperties(
	db: D1Database,
	membership: ActiveMembership,
	filter: { status?: "active" | "inactive" },
): Promise<PropertyListResponse> {
	assertCanManageInventory(membership);
	const rows = await listPropertyRows(db, membership.organizationId, filter);
	return { items: rows.map(toPropertyResponse) };
}

export async function getProperty(
	db: D1Database,
	membership: ActiveMembership,
	propertyId: string,
): Promise<PropertyResponse> {
	assertCanManageInventory(membership);
	return toPropertyResponse(await requireProperty(db, membership.organizationId, propertyId));
}

function mapWriteError(error: unknown): never {
	if (isUniqueViolation(error)) {
		throw new ConflictError("Property code is already in use");
	}
	if (isTriggerAbort(error, "property gender conflicts with existing rooms")) {
		throw new ConflictError("Property gender conflicts with existing rooms");
	}
	throw error;
}

export async function createProperty(
	db: D1Database,
	membership: ActiveMembership,
	input: PropertyCreateInput,
): Promise<PropertyResponse> {
	assertCanManageInventory(membership);
	await assertCanAddProperty(db, membership.organizationId);

	const id = crypto.randomUUID();
	try {
		await insertPropertyStatement(db, {
			id,
			organizationId: membership.organizationId,
			name: input.name.trim(),
			code: input.code,
			accommodationGender: input.accommodationGender,
			addressLine: blankToNull(input.addressLine) ?? null,
			city: blankToNull(input.city) ?? null,
			region: blankToNull(input.region) ?? null,
			postalCode: blankToNull(input.postalCode) ?? null,
			countryCode: input.countryCode ?? null,
			status: input.status ?? "active",
			// Product default: food is included in rent.
			foodIncluded: boolToInt(input.foodIncluded ?? true),
			contactPhone: blankToNull(input.contactPhone) ?? null,
		}).run();
	} catch (error) {
		mapWriteError(error);
	}

	return toPropertyResponse(await requireProperty(db, membership.organizationId, id));
}

export async function updateProperty(
	db: D1Database,
	membership: ActiveMembership,
	propertyId: string,
	input: PropertyUpdateInput,
): Promise<PropertyResponse> {
	assertCanManageInventory(membership);
	await requireProperty(db, membership.organizationId, propertyId);

	const patch: PropertyPatch = {
		name: input.name?.trim(),
		code: input.code,
		accommodationGender: input.accommodationGender,
		addressLine: blankToNull(input.addressLine),
		city: blankToNull(input.city),
		region: blankToNull(input.region),
		postalCode: blankToNull(input.postalCode),
		countryCode: input.countryCode,
		status: input.status,
		foodIncluded: input.foodIncluded === undefined ? undefined : boolToInt(input.foodIncluded),
		contactPhone: blankToNull(input.contactPhone),
	};

	try {
		await updatePropertyRow(db, membership.organizationId, propertyId, patch);
	} catch (error) {
		mapWriteError(error);
	}

	return toPropertyResponse(await requireProperty(db, membership.organizationId, propertyId));
}

/** Rooms, applications, stays, and files reference properties with ON DELETE RESTRICT. */
export async function removeProperty(
	db: D1Database,
	membership: ActiveMembership,
	propertyId: string,
): Promise<{ message: string }> {
	assertCanManageInventory(membership);
	await requireProperty(db, membership.organizationId, propertyId);

	try {
		const changes = await deleteProperty(db, membership.organizationId, propertyId);
		if (changes === 0) {
			throw new NotFoundError("Property not found");
		}
	} catch (error) {
		if (isForeignKeyViolation(error)) {
			throw new ConflictError(
				"Property is still referenced by rooms, applications, or stays. Mark it inactive instead.",
			);
		}
		throw error;
	}

	return { message: "Property deleted" };
}
