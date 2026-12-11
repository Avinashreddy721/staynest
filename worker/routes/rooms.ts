import { createRoute, z } from "@hono/zod-openapi";
import {
	actionMessageSchema,
	atLeastOneField,
	errorResponses,
	jsonBody,
	jsonResponse,
	organizationParamsSchema,
	uuidSchema,
} from "./common.ts";

export const roomSchema = z
	.object({
		id: uuidSchema,
		organizationId: uuidSchema,
		propertyId: uuidSchema,
		name: z.string(),
		code: z.string(),
		floorLabel: z.string().nullable(),
		accommodationGender: z.enum(["men", "women"]),
		status: z.enum(["active", "maintenance", "inactive"]),
		monthlyRentMinor: z.number().int().nullable(),
		securityDepositMinor: z.number().int().nullable(),
		bedCount: z.number().int(),
		availableBedCount: z.number().int(),
		createdAt: z.string(),
		updatedAt: z.string(),
	})
	.openapi("Room");

const roomListSchema = z.object({ items: z.array(roomSchema) }).openapi("RoomList");

const propertyRoomsParamsSchema = organizationParamsSchema.extend({
	propertyId: uuidSchema.openapi({ param: { name: "propertyId", in: "path" } }),
});

const roomParamsSchema = organizationParamsSchema.extend({
	roomId: uuidSchema.openapi({ param: { name: "roomId", in: "path" } }),
});

const roomFields = z.object({
	name: z.string().trim().min(1).max(120),
	code: z
		.string()
		.trim()
		.toLowerCase()
		.min(1)
		.max(32)
		.regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens"),
	floorLabel: z.string().trim().max(32).nullable().optional(),
	accommodationGender: z.enum(["men", "women"]).optional(),
	status: z.enum(["active", "maintenance", "inactive"]).optional(),
	monthlyRentMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
	securityDepositMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
});

export const createRoomBodySchema = roomFields.openapi("CreateRoomRequest");

export const updateRoomBodySchema = roomFields
	.partial()
	.refine(atLeastOneField, "At least one field is required")
	.openapi("UpdateRoomRequest");

const tag = ["Rooms"];

export const listRoomsRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/properties/{propertyId}/rooms",
	tags: tag,
	summary: "List rooms in a property",
	description: "owner/admin/staff.",
	request: { params: propertyRoomsParamsSchema },
	responses: {
		200: jsonResponse("Rooms", roomListSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const createRoomRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/properties/{propertyId}/rooms",
	tags: tag,
	summary: "Create a room in a property",
	description:
		"Room gender is taken from single-gender properties and required for segregated properties.",
	request: {
		params: propertyRoomsParamsSchema,
		body: jsonBody(createRoomBodySchema),
	},
	responses: {
		201: jsonResponse("Created room", roomSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const getRoomRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/rooms/{roomId}",
	tags: tag,
	summary: "Get a room",
	request: { params: roomParamsSchema },
	responses: {
		200: jsonResponse("Room", roomSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const updateRoomRoute = createRoute({
	method: "patch",
	path: "/api/organizations/{organizationId}/rooms/{roomId}",
	tags: tag,
	summary: "Update a room",
	request: {
		params: roomParamsSchema,
		body: jsonBody(updateRoomBodySchema),
	},
	responses: {
		200: jsonResponse("Updated room", roomSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const deleteRoomRoute = createRoute({
	method: "delete",
	path: "/api/organizations/{organizationId}/rooms/{roomId}",
	tags: tag,
	summary: "Delete a room",
	description: "Fails with 409 while beds or stays reference it.",
	request: { params: roomParamsSchema },
	responses: {
		200: jsonResponse("Deleted", actionMessageSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});
