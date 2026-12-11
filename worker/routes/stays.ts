import { createRoute, z } from "@hono/zod-openapi";
import {
	errorResponses,
	isoDateSchema,
	jsonBody,
	jsonResponse,
	organizationParamsSchema,
	paginationQuerySchema,
	uuidSchema,
} from "./common.ts";

const stayStatusSchema = z.enum(["planned", "active", "completed", "cancelled"]);

export const staySchema = z
	.object({
		id: uuidSchema,
		organizationId: uuidSchema,
		residentProfileId: uuidSchema,
		residentUserId: uuidSchema,
		residentName: z.string(),
		residentEmail: z.string(),
		propertyId: uuidSchema,
		propertyName: z.string(),
		roomId: uuidSchema,
		roomName: z.string(),
		bedId: uuidSchema,
		bedLabel: z.string(),
		startDate: z.string(),
		endDate: z.string().nullable(),
		status: stayStatusSchema,
		createdAt: z.string(),
		updatedAt: z.string(),
	})
	.openapi("Stay");

const stayListSchema = z
	.object({
		items: z.array(staySchema),
		limit: z.number().int(),
		offset: z.number().int(),
	})
	.openapi("StayList");

const myStayListSchema = z.object({ items: z.array(staySchema) }).openapi("MyStayList");

const stayParamsSchema = organizationParamsSchema.extend({
	stayId: uuidSchema.openapi({ param: { name: "stayId", in: "path" } }),
});

export const createStayBodySchema = z
	.object({
		residentProfileId: uuidSchema,
		bedId: uuidSchema,
		startDate: isoDateSchema,
		status: z.enum(["planned", "active"]).optional(),
	})
	.openapi("CreateStayRequest");

export const completeStayBodySchema = z
	.object({
		endDate: isoDateSchema.optional(),
	})
	.openapi("CompleteStayRequest");

const tag = ["Stays"];

export const listStaysRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/stays",
	tags: tag,
	summary: "List stays",
	description: "owner/admin/staff.",
	request: {
		params: organizationParamsSchema,
		query: paginationQuerySchema.extend({
			status: stayStatusSchema.optional(),
			propertyId: uuidSchema.optional(),
			residentProfileId: uuidSchema.optional(),
		}),
	},
	responses: {
		200: jsonResponse("Stays", stayListSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

// Registered before `{stayId}` so "mine" is never parsed as an id.
export const listMyStaysRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/stays/mine",
	tags: tag,
	summary: "My stays",
	description: "Any active member. Only the caller's own stays are returned.",
	request: { params: organizationParamsSchema },
	responses: {
		200: jsonResponse("My stays", myStayListSchema),
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

export const createStayRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/stays",
	tags: tag,
	summary: "Create a stay (assign a bed)",
	description:
		"owner/admin/staff. status defaults to active: the stay is created and the bed becomes occupied in one batch. Out-of-service and occupied beds are rejected. status planned records a future stay without touching the bed.",
	request: {
		params: organizationParamsSchema,
		body: jsonBody(createStayBodySchema),
	},
	responses: {
		201: jsonResponse("Created stay", staySchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const getStayRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/stays/{stayId}",
	tags: tag,
	summary: "Get a stay",
	description: "Staff roles: any stay. Residents: only their own.",
	request: { params: stayParamsSchema },
	responses: {
		200: jsonResponse("Stay", staySchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const activateStayRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/stays/{stayId}/activate",
	tags: tag,
	summary: "Activate a planned stay",
	description: "owner/admin/staff. Sets the stay active and the bed occupied in one batch.",
	request: { params: stayParamsSchema },
	responses: {
		200: jsonResponse("Activated stay", staySchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const completeStayRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/stays/{stayId}/complete",
	tags: tag,
	summary: "Complete an active stay",
	description:
		"owner/admin/staff. endDate defaults to today (UTC). Frees the bed unless it is out of service.",
	request: {
		params: stayParamsSchema,
		body: {
			required: false,
			content: {
				"application/json": {
					schema: completeStayBodySchema,
				},
			},
		},
	},
	responses: {
		200: jsonResponse("Completed stay", staySchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const cancelStayRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/stays/{stayId}/cancel",
	tags: tag,
	summary: "Cancel a planned stay",
	description: "owner/admin/staff. Active stays must be completed instead.",
	request: { params: stayParamsSchema },
	responses: {
		200: jsonResponse("Cancelled stay", staySchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});
