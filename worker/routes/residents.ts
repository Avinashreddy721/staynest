import { createRoute, z } from "@hono/zod-openapi";
import {
	atLeastOneField,
	errorResponses,
	jsonBody,
	jsonResponse,
	organizationParamsSchema,
	paginationQuerySchema,
	uuidSchema,
} from "./common.ts";

const activeStaySummarySchema = z
	.object({
		stayId: uuidSchema,
		startDate: z.string(),
		propertyId: uuidSchema,
		propertyName: z.string(),
		roomId: uuidSchema,
		roomName: z.string(),
		bedId: uuidSchema,
		bedLabel: z.string(),
	})
	.openapi("ResidentActiveStay");

export const residentProfileSchema = z
	.object({
		id: uuidSchema,
		organizationId: uuidSchema,
		userId: uuidSchema,
		fullName: z.string(),
		email: z.string(),
		phone: z.string().nullable(),
		emergencyContactName: z.string().nullable(),
		emergencyContactPhone: z.string().nullable(),
		membershipStatus: z.enum(["active", "suspended"]),
		activeStay: activeStaySummarySchema.nullable(),
		createdAt: z.string(),
		updatedAt: z.string(),
	})
	.openapi("ResidentProfile");

const residentProfileListSchema = z
	.object({
		items: z.array(residentProfileSchema),
		limit: z.number().int(),
		offset: z.number().int(),
	})
	.openapi("ResidentProfileList");

const residentParamsSchema = organizationParamsSchema.extend({
	residentId: uuidSchema.openapi({ param: { name: "residentId", in: "path" } }),
});

const nullablePhone = z.string().trim().max(32).nullable().optional();

export const updateResidentBodySchema = z
	.object({
		phone: nullablePhone,
		emergencyContactName: z.string().trim().max(120).nullable().optional(),
		emergencyContactPhone: nullablePhone,
	})
	.refine(atLeastOneField, "At least one field is required")
	.openapi("UpdateResidentRequest");

const tag = ["Residents"];

export const listResidentsRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/residents",
	tags: tag,
	summary: "List resident profiles",
	description: "owner/admin/staff. Optional `q` matches name or email.",
	request: {
		params: organizationParamsSchema,
		query: paginationQuerySchema.extend({
			q: z.string().trim().min(1).max(100).optional(),
		}),
	},
	responses: {
		200: jsonResponse("Residents", residentProfileListSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

// `me` routes are registered before `{residentId}` so "me" is never parsed as an id.
export const getMyResidentProfileRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/residents/me",
	tags: tag,
	summary: "My resident profile",
	request: { params: organizationParamsSchema },
	responses: {
		200: jsonResponse("Profile", residentProfileSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const updateMyResidentProfileRoute = createRoute({
	method: "patch",
	path: "/api/organizations/{organizationId}/residents/me",
	tags: tag,
	summary: "Update my resident contact details",
	description: "Residents only. Phone and emergency contact fields.",
	request: {
		params: organizationParamsSchema,
		body: jsonBody(updateResidentBodySchema),
	},
	responses: {
		200: jsonResponse("Updated profile", residentProfileSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const getResidentRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/residents/{residentId}",
	tags: tag,
	summary: "Get a resident profile",
	description: "owner/admin/staff. `residentId` is the resident profile id.",
	request: { params: residentParamsSchema },
	responses: {
		200: jsonResponse("Profile", residentProfileSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const updateResidentRoute = createRoute({
	method: "patch",
	path: "/api/organizations/{organizationId}/residents/{residentId}",
	tags: tag,
	summary: "Update a resident profile",
	description: "owner/admin/staff.",
	request: {
		params: residentParamsSchema,
		body: jsonBody(updateResidentBodySchema),
	},
	responses: {
		200: jsonResponse("Updated profile", residentProfileSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});
