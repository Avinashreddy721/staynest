import { createRoute, z } from "@hono/zod-openapi";
import {
	actionMessageSchema,
	atLeastOneField,
	errorResponses,
	jsonBody,
	jsonResponse,
	organizationParamsSchema,
	paginationQuerySchema,
	uuidSchema,
} from "./common.ts";

export const bedSchema = z
	.object({
		id: uuidSchema,
		organizationId: uuidSchema,
		roomId: uuidSchema,
		roomName: z.string(),
		propertyId: uuidSchema,
		propertyName: z.string(),
		label: z.string(),
		status: z.enum(["available", "occupied", "reserved", "out_of_service"]),
		createdAt: z.string(),
		updatedAt: z.string(),
	})
	.openapi("Bed");

const bedListSchema = z.object({ items: z.array(bedSchema) }).openapi("BedList");

const roomBedsParamsSchema = organizationParamsSchema.extend({
	roomId: uuidSchema.openapi({ param: { name: "roomId", in: "path" } }),
});

const bedParamsSchema = organizationParamsSchema.extend({
	bedId: uuidSchema.openapi({ param: { name: "bedId", in: "path" } }),
});

const bedFields = z.object({
	label: z
		.string()
		.trim()
		.toLowerCase()
		.min(1)
		.max(16)
		.regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens"),
	// `occupied` is derived from active stays and cannot be set directly.
	status: z.enum(["available", "reserved", "out_of_service"]).optional(),
});

export const createBedBodySchema = bedFields.openapi("CreateBedRequest");

export const updateBedBodySchema = bedFields
	.partial()
	.refine(atLeastOneField, "At least one field is required")
	.openapi("UpdateBedRequest");

export const searchBedsQuerySchema = paginationQuerySchema.extend({
	propertyId: uuidSchema.optional(),
	status: z.enum(["available", "occupied", "reserved", "out_of_service"]).optional(),
});

const tag = ["Beds"];

export const searchBedsRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/beds",
	tags: tag,
	summary: "Search beds across the organization",
	description: "owner/admin/staff. Useful for finding available beds before assigning a stay.",
	request: {
		params: organizationParamsSchema,
		query: searchBedsQuerySchema,
	},
	responses: {
		200: jsonResponse("Beds", bedListSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

export const listBedsRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/rooms/{roomId}/beds",
	tags: tag,
	summary: "List beds in a room",
	request: { params: roomBedsParamsSchema },
	responses: {
		200: jsonResponse("Beds", bedListSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const createBedRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/rooms/{roomId}/beds",
	tags: tag,
	summary: "Create a bed in a room",
	request: {
		params: roomBedsParamsSchema,
		body: jsonBody(createBedBodySchema),
	},
	responses: {
		201: jsonResponse("Created bed", bedSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const getBedRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/beds/{bedId}",
	tags: tag,
	summary: "Get a bed",
	request: { params: bedParamsSchema },
	responses: {
		200: jsonResponse("Bed", bedSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const updateBedRoute = createRoute({
	method: "patch",
	path: "/api/organizations/{organizationId}/beds/{bedId}",
	tags: tag,
	summary: "Update a bed",
	description:
		"Status of an occupied bed cannot be changed; complete the active stay first. Occupied cannot be set directly.",
	request: {
		params: bedParamsSchema,
		body: jsonBody(updateBedBodySchema),
	},
	responses: {
		200: jsonResponse("Updated bed", bedSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const deleteBedRoute = createRoute({
	method: "delete",
	path: "/api/organizations/{organizationId}/beds/{bedId}",
	tags: tag,
	summary: "Delete a bed",
	description: "Fails with 409 when the bed has stay history.",
	request: { params: bedParamsSchema },
	responses: {
		200: jsonResponse("Deleted", actionMessageSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});
