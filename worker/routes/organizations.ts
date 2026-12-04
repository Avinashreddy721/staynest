import { createRoute, z } from "@hono/zod-openapi";
import {
	atLeastOneField,
	errorResponses,
	jsonBody,
	jsonResponse,
	organizationParamsSchema,
	uuidSchema,
} from "./common.ts";

const publicPropertySchema = z
	.object({
		id: uuidSchema,
		name: z.string(),
		code: z.string(),
		accommodationGender: z.enum(["men", "women", "segregated"]),
		city: z.string().nullable(),
		foodIncluded: z.boolean(),
	})
	.openapi("PublicPropertySummary");

const publicOrganizationSchema = z
	.object({
		id: uuidSchema,
		name: z.string(),
		slug: z.string(),
		contactEmail: z.string().nullable(),
		contactPhone: z.string().nullable(),
		city: z.string().nullable(),
		region: z.string().nullable(),
		description: z.string().nullable(),
		properties: z.array(publicPropertySchema),
	})
	.openapi("PublicOrganization");

export const publicOrganizationListSchema = z
	.object({
		items: z.array(publicOrganizationSchema),
		total: z.number().int(),
		limit: z.number().int(),
		offset: z.number().int(),
	})
	.openapi("PublicOrganizationList");

export const organizationSchema = z
	.object({
		id: uuidSchema,
		name: z.string(),
		slug: z.string(),
		status: z.enum(["active", "suspended"]),
		contactEmail: z.string().nullable(),
		contactPhone: z.string().nullable(),
		addressLine: z.string().nullable(),
		city: z.string().nullable(),
		region: z.string().nullable(),
		description: z.string().nullable(),
		createdAt: z.string(),
		updatedAt: z.string(),
	})
	.openapi("Organization");

export const publicOrganizationsQuerySchema = z.object({
	limit: z.coerce.number().int().min(1).max(50).default(20),
	offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

const nullableText = (max: number) => z.string().trim().max(max).nullable().optional();

export const updateOrganizationBodySchema = z
	.object({
		name: z.string().trim().min(1).max(120).optional(),
		contactEmail: z.string().trim().toLowerCase().email().max(254).nullable().optional(),
		contactPhone: nullableText(32),
		addressLine: nullableText(200),
		city: nullableText(80),
		region: nullableText(80),
		description: nullableText(1000),
	})
	.refine(atLeastOneField, "At least one field is required")
	.openapi("UpdateOrganizationRequest");

export const listPublicOrganizationsRoute = createRoute({
	method: "get",
	path: "/api/organizations/public",
	tags: ["Organizations"],
	summary: "List public organizations",
	description:
		"Unauthenticated. Active organizations with their active properties, for the registration form.",
	request: { query: publicOrganizationsQuerySchema },
	responses: {
		200: jsonResponse("Public organizations", publicOrganizationListSchema),
		400: errorResponses[400],
	},
});

export const getOrganizationRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}",
	tags: ["Organizations"],
	summary: "Get organization profile",
	description: "Any active member of the organization.",
	request: { params: organizationParamsSchema },
	responses: {
		200: jsonResponse("Organization", organizationSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const updateOrganizationRoute = createRoute({
	method: "patch",
	path: "/api/organizations/{organizationId}",
	tags: ["Organizations"],
	summary: "Update organization profile",
	description: "owner/admin only. Slug and status cannot be changed here.",
	request: {
		params: organizationParamsSchema,
		body: jsonBody(updateOrganizationBodySchema),
	},
	responses: {
		200: jsonResponse("Updated organization", organizationSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});
