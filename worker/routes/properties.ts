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

export const propertySchema = z
	.object({
		id: uuidSchema,
		organizationId: uuidSchema,
		name: z.string(),
		code: z.string(),
		accommodationGender: z.enum(["men", "women", "segregated"]),
		addressLine: z.string().nullable(),
		city: z.string().nullable(),
		region: z.string().nullable(),
		postalCode: z.string().nullable(),
		countryCode: z.string().nullable(),
		status: z.enum(["active", "inactive"]),
		foodIncluded: z.boolean(),
		contactPhone: z.string().nullable(),
		roomCount: z.number().int(),
		bedCount: z.number().int(),
		createdAt: z.string(),
		updatedAt: z.string(),
	})
	.openapi("Property");

const propertyListSchema = z
	.object({ items: z.array(propertySchema) })
	.openapi("PropertyList");

const propertyParamsSchema = organizationParamsSchema.extend({
	propertyId: uuidSchema.openapi({ param: { name: "propertyId", in: "path" } }),
});

const nullableText = (max: number) => z.string().trim().max(max).nullable().optional();

// No defaults here: PATCH reuses this shape via .partial(); the service applies defaults on create.
const propertyFields = z.object({
	name: z.string().trim().min(1).max(120),
	code: z
		.string()
		.trim()
		.toLowerCase()
		.min(1)
		.max(32)
		.regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens"),
	accommodationGender: z.enum(["men", "women", "segregated"]),
	addressLine: nullableText(200),
	city: nullableText(80),
	region: nullableText(80),
	postalCode: nullableText(16),
	countryCode: z
		.string()
		.trim()
		.toUpperCase()
		.regex(/^[A-Z]{2}$/, "Use a two-letter ISO country code")
		.nullable()
		.optional(),
	status: z.enum(["active", "inactive"]).optional(),
	foodIncluded: z.boolean().optional(),
	contactPhone: nullableText(32),
});

export const createPropertyBodySchema = propertyFields.openapi("CreatePropertyRequest");

export const updatePropertyBodySchema = propertyFields
	.partial()
	.refine(atLeastOneField, "At least one field is required")
	.openapi("UpdatePropertyRequest");

const tag = ["Properties"];

export const listPropertiesRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/properties",
	tags: tag,
	summary: "List properties",
	description: "owner/admin/staff.",
	request: {
		params: organizationParamsSchema,
		query: z.object({ status: z.enum(["active", "inactive"]).optional() }),
	},
	responses: {
		200: jsonResponse("Properties", propertyListSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

export const createPropertyRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/properties",
	tags: tag,
	summary: "Create a property",
	description: "owner/admin/staff. food_included defaults to true.",
	request: {
		params: organizationParamsSchema,
		body: jsonBody(createPropertyBodySchema),
	},
	responses: {
		201: jsonResponse("Created property", propertySchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		409: errorResponses[409],
	},
});

export const getPropertyRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/properties/{propertyId}",
	tags: tag,
	summary: "Get a property",
	request: { params: propertyParamsSchema },
	responses: {
		200: jsonResponse("Property", propertySchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const updatePropertyRoute = createRoute({
	method: "patch",
	path: "/api/organizations/{organizationId}/properties/{propertyId}",
	tags: tag,
	summary: "Update a property",
	request: {
		params: propertyParamsSchema,
		body: jsonBody(updatePropertyBodySchema),
	},
	responses: {
		200: jsonResponse("Updated property", propertySchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const deletePropertyRoute = createRoute({
	method: "delete",
	path: "/api/organizations/{organizationId}/properties/{propertyId}",
	tags: tag,
	summary: "Delete a property",
	description: "Fails with 409 while rooms, applications, stays, or files reference it.",
	request: { params: propertyParamsSchema },
	responses: {
		200: jsonResponse("Deleted", actionMessageSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});
