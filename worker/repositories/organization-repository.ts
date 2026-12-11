import { buildPatchStatement } from "../lib/sql.ts";

export type OrganizationRow = {
	id: string;
	name: string;
	slug: string;
	status: "active" | "suspended";
};

export type OrganizationDetailRow = OrganizationRow & {
	contact_email: string | null;
	contact_phone: string | null;
	address_line: string | null;
	city: string | null;
	region: string | null;
	description: string | null;
	created_at: string;
	updated_at: string;
};

export type PublicOrganizationRow = {
	id: string;
	name: string;
	slug: string;
	contact_email: string | null;
	contact_phone: string | null;
	city: string | null;
	region: string | null;
	description: string | null;
};

export type PublicPropertyRow = {
	id: string;
	organization_id: string;
	name: string;
	code: string;
	accommodation_gender: "men" | "women" | "segregated";
	city: string | null;
	food_included: number;
};

export type OrganizationPatch = {
	name?: string;
	contactEmail?: string | null;
	contactPhone?: string | null;
	addressLine?: string | null;
	city?: string | null;
	region?: string | null;
	description?: string | null;
};

const ORGANIZATION_PATCH_COLUMNS = {
	name: "name",
	contactEmail: "contact_email",
	contactPhone: "contact_phone",
	addressLine: "address_line",
	city: "city",
	region: "region",
	description: "description",
} as const;

export async function findOrganizationById(
	db: D1Database,
	organizationId: string,
): Promise<OrganizationRow | null> {
	return db
		.prepare(
			`SELECT id, name, slug, status
			FROM organizations
			WHERE id = ?`,
		)
		.bind(organizationId)
		.first<OrganizationRow>();
}

export async function findOrganizationDetailById(
	db: D1Database,
	organizationId: string,
): Promise<OrganizationDetailRow | null> {
	return db
		.prepare(
			`SELECT
				id, name, slug, status,
				contact_email, contact_phone, address_line, city, region, description,
				created_at, updated_at
			FROM organizations
			WHERE id = ?`,
		)
		.bind(organizationId)
		.first<OrganizationDetailRow>();
}

export async function propertyBelongsToOrganization(
	db: D1Database,
	organizationId: string,
	propertyId: string,
): Promise<boolean> {
	const row = await db
		.prepare(
			`SELECT id
			FROM properties
			WHERE organization_id = ?
				AND id = ?`,
		)
		.bind(organizationId, propertyId)
		.first<{ id: string }>();
	return Boolean(row);
}

/** Returns the number of rows changed (0 when the organization does not exist or the patch is empty). */
export async function updateOrganization(
	db: D1Database,
	organizationId: string,
	patch: OrganizationPatch,
): Promise<number> {
	const statement = buildPatchStatement(db, {
		table: "organizations",
		columns: ORGANIZATION_PATCH_COLUMNS,
		patch,
		whereSql: "id = ?",
		whereBinds: [organizationId],
	});
	if (!statement) {
		return 0;
	}
	const result = await statement.run();
	return result.meta.changes ?? 0;
}

export async function listPublicOrganizations(
	db: D1Database,
	page: { limit: number; offset: number },
): Promise<PublicOrganizationRow[]> {
	const result = await db
		.prepare(
			`SELECT id, name, slug, contact_email, contact_phone, city, region, description
			FROM organizations
			WHERE status = 'active'
			ORDER BY name ASC, id ASC
			LIMIT ? OFFSET ?`,
		)
		.bind(page.limit, page.offset)
		.all<PublicOrganizationRow>();
	return result.results;
}

/** Active properties for the same page of active organizations returned by listPublicOrganizations. */
export async function listPublicPropertiesForOrganizationPage(
	db: D1Database,
	page: { limit: number; offset: number },
): Promise<PublicPropertyRow[]> {
	const result = await db
		.prepare(
			`SELECT
				p.id, p.organization_id, p.name, p.code, p.accommodation_gender, p.city, p.food_included
			FROM properties p
			WHERE p.status = 'active'
				AND p.organization_id IN (
					SELECT o.id
					FROM organizations o
					WHERE o.status = 'active'
					ORDER BY o.name ASC, o.id ASC
					LIMIT ? OFFSET ?
				)
			ORDER BY p.name ASC, p.id ASC`,
		)
		.bind(page.limit, page.offset)
		.all<PublicPropertyRow>();
	return result.results;
}

export async function countPublicOrganizations(db: D1Database): Promise<number> {
	const row = await db
		.prepare("SELECT COUNT(*) AS count FROM organizations WHERE status = 'active'")
		.first<{ count: number }>();
	return row?.count ?? 0;
}

/** Counts every organization regardless of status. Used by one-time bootstrap. */
export async function countOrganizations(db: D1Database): Promise<number> {
	const row = await db
		.prepare("SELECT COUNT(*) AS count FROM organizations")
		.first<{ count: number }>();
	return row?.count ?? 0;
}

export async function organizationSlugExists(db: D1Database, slug: string): Promise<boolean> {
	const row = await db
		.prepare("SELECT 1 AS found FROM organizations WHERE slug = ?")
		.bind(slug)
		.first<{ found: number }>();
	return Boolean(row);
}

export function insertOrganizationStatement(
	db: D1Database,
	input: { id: string; name: string; slug: string },
): D1PreparedStatement {
	return db
		.prepare("INSERT INTO organizations (id, name, slug) VALUES (?, ?, ?)")
		.bind(input.id, input.name, input.slug);
}

/** Inserts the organization only while the table is empty (bootstrap race guard). */
export function insertOrganizationIfNoneExistStatement(
	db: D1Database,
	input: { id: string; name: string; slug: string },
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO organizations (id, name, slug)
			SELECT ?1, ?2, ?3
			WHERE NOT EXISTS (SELECT 1 FROM organizations)`,
		)
		.bind(input.id, input.name, input.slug);
}
