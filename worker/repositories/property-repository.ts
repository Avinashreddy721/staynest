import { buildPatchStatement } from "../lib/sql.ts";

export type PropertyRow = {
	id: string;
	organization_id: string;
	name: string;
	code: string;
	accommodation_gender: "men" | "women" | "segregated";
	address_line: string | null;
	city: string | null;
	region: string | null;
	postal_code: string | null;
	country_code: string | null;
	status: "active" | "inactive";
	/** INTEGER 0/1 */
	food_included: number;
	contact_phone: string | null;
	room_count: number;
	bed_count: number;
	created_at: string;
	updated_at: string;
};

export type PropertyPatch = {
	name?: string;
	code?: string;
	accommodationGender?: "men" | "women" | "segregated";
	addressLine?: string | null;
	city?: string | null;
	region?: string | null;
	postalCode?: string | null;
	countryCode?: string | null;
	status?: "active" | "inactive";
	/** INTEGER 0/1 */
	foodIncluded?: 0 | 1;
	contactPhone?: string | null;
};

const PROPERTY_PATCH_COLUMNS = {
	name: "name",
	code: "code",
	accommodationGender: "accommodation_gender",
	addressLine: "address_line",
	city: "city",
	region: "region",
	postalCode: "postal_code",
	countryCode: "country_code",
	status: "status",
	foodIncluded: "food_included",
	contactPhone: "contact_phone",
} as const;

const PROPERTY_SELECT = `SELECT
	p.id, p.organization_id, p.name, p.code, p.accommodation_gender,
	p.address_line, p.city, p.region, p.postal_code, p.country_code,
	p.status, p.food_included, p.contact_phone, p.created_at, p.updated_at,
	(
		SELECT COUNT(*) FROM rooms r
		WHERE r.organization_id = p.organization_id AND r.property_id = p.id
	) AS room_count,
	(
		SELECT COUNT(*) FROM beds b
		INNER JOIN rooms r2 ON r2.organization_id = b.organization_id AND r2.id = b.room_id
		WHERE r2.organization_id = p.organization_id AND r2.property_id = p.id
	) AS bed_count
FROM properties p`;

export async function listProperties(
	db: D1Database,
	organizationId: string,
	filter: { status?: "active" | "inactive" },
): Promise<PropertyRow[]> {
	const status = filter.status ?? null;
	const result = await db
		.prepare(
			`${PROPERTY_SELECT}
			WHERE p.organization_id = ?1
				AND (?2 IS NULL OR p.status = ?2)
			ORDER BY p.name ASC, p.id ASC`,
		)
		.bind(organizationId, status)
		.all<PropertyRow>();
	return result.results;
}

export async function findProperty(
	db: D1Database,
	organizationId: string,
	propertyId: string,
): Promise<PropertyRow | null> {
	return db
		.prepare(
			`${PROPERTY_SELECT}
			WHERE p.organization_id = ? AND p.id = ?`,
		)
		.bind(organizationId, propertyId)
		.first<PropertyRow>();
}

export function insertPropertyStatement(
	db: D1Database,
	input: {
		id: string;
		organizationId: string;
		name: string;
		code: string;
		accommodationGender: "men" | "women" | "segregated";
		addressLine: string | null;
		city: string | null;
		region: string | null;
		postalCode: string | null;
		countryCode: string | null;
		status: "active" | "inactive";
		foodIncluded: 0 | 1;
		contactPhone: string | null;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO properties (
				id, organization_id, name, code, accommodation_gender,
				address_line, city, region, postal_code, country_code,
				status, food_included, contact_phone
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			input.id,
			input.organizationId,
			input.name,
			input.code,
			input.accommodationGender,
			input.addressLine,
			input.city,
			input.region,
			input.postalCode,
			input.countryCode,
			input.status,
			input.foodIncluded,
			input.contactPhone,
		);
}

/** Returns rows changed (0 when not found in the organization or the patch is empty). */
export async function updateProperty(
	db: D1Database,
	organizationId: string,
	propertyId: string,
	patch: PropertyPatch,
): Promise<number> {
	const statement = buildPatchStatement(db, {
		table: "properties",
		columns: PROPERTY_PATCH_COLUMNS,
		patch,
		whereSql: "organization_id = ? AND id = ?",
		whereBinds: [organizationId, propertyId],
	});
	if (!statement) {
		return 0;
	}
	const result = await statement.run();
	return result.meta.changes ?? 0;
}

export async function deleteProperty(
	db: D1Database,
	organizationId: string,
	propertyId: string,
): Promise<number> {
	const result = await db
		.prepare("DELETE FROM properties WHERE organization_id = ? AND id = ?")
		.bind(organizationId, propertyId)
		.run();
	return result.meta.changes ?? 0;
}
