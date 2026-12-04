import { NotFoundError } from "../lib/errors.ts";
import { blankToNull, intToBool } from "../lib/sql.ts";
import type {
	OrganizationResponse,
	PublicOrganization,
	PublicOrganizationListResponse,
} from "../../shared/types/organization.ts";
import {
	countPublicOrganizations,
	findOrganizationDetailById,
	listPublicOrganizations as listPublicOrganizationRows,
	listPublicPropertiesForOrganizationPage,
	updateOrganization as updateOrganizationRow,
	type OrganizationDetailRow,
	type OrganizationPatch,
} from "../repositories/organization-repository.ts";
import { assertCanManageOrg, type ActiveMembership } from "./authorization-service.ts";

function toOrganizationResponse(row: OrganizationDetailRow): OrganizationResponse {
	return {
		id: row.id,
		name: row.name,
		slug: row.slug,
		status: row.status,
		contactEmail: row.contact_email,
		contactPhone: row.contact_phone,
		addressLine: row.address_line,
		city: row.city,
		region: row.region,
		description: row.description,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

/** Public: active organizations and their active properties, for the registration form. */
export async function listPublicOrganizations(
	db: D1Database,
	page: { limit: number; offset: number },
): Promise<PublicOrganizationListResponse> {
	const [organizations, properties, total] = await Promise.all([
		listPublicOrganizationRows(db, page),
		listPublicPropertiesForOrganizationPage(db, page),
		countPublicOrganizations(db),
	]);

	const propertiesByOrganization = new Map<string, PublicOrganization["properties"]>();
	for (const property of properties) {
		const list = propertiesByOrganization.get(property.organization_id) ?? [];
		list.push({
			id: property.id,
			name: property.name,
			code: property.code,
			accommodationGender: property.accommodation_gender,
			city: property.city,
			foodIncluded: intToBool(property.food_included),
		});
		propertiesByOrganization.set(property.organization_id, list);
	}

	return {
		items: organizations.map((row) => ({
			id: row.id,
			name: row.name,
			slug: row.slug,
			contactEmail: row.contact_email,
			contactPhone: row.contact_phone,
			city: row.city,
			region: row.region,
			description: row.description,
			properties: propertiesByOrganization.get(row.id) ?? [],
		})),
		total,
		limit: page.limit,
		offset: page.offset,
	};
}

/** Any active member may read their own organization's profile. */
export async function getOrganization(
	db: D1Database,
	membership: ActiveMembership,
): Promise<OrganizationResponse> {
	const row = await findOrganizationDetailById(db, membership.organizationId);
	if (!row) {
		throw new NotFoundError("Organization not found");
	}
	return toOrganizationResponse(row);
}

export type OrganizationUpdateInput = {
	name?: string;
	contactEmail?: string | null;
	contactPhone?: string | null;
	addressLine?: string | null;
	city?: string | null;
	region?: string | null;
	description?: string | null;
};

/** owner/admin only. Slug and status are not editable through this endpoint. */
export async function updateOrganization(
	db: D1Database,
	membership: ActiveMembership,
	input: OrganizationUpdateInput,
): Promise<OrganizationResponse> {
	assertCanManageOrg(membership);

	const contactEmail = blankToNull(input.contactEmail);
	const patch: OrganizationPatch = {
		name: input.name?.trim(),
		contactEmail:
			contactEmail === undefined || contactEmail === null
				? contactEmail
				: contactEmail.toLowerCase(),
		contactPhone: blankToNull(input.contactPhone),
		addressLine: blankToNull(input.addressLine),
		city: blankToNull(input.city),
		region: blankToNull(input.region),
		description: blankToNull(input.description),
	};

	await updateOrganizationRow(db, membership.organizationId, patch);
	return getOrganization(db, membership);
}
