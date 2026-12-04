import { createRoute, z } from "@hono/zod-openapi";
import { residentProfileSchema } from "./residents.ts";
import { staySchema } from "./stays.ts";
import {
	errorResponses,
	jsonResponse,
	organizationParamsSchema,
	uuidSchema,
} from "./common.ts";

const adminDashboardSchema = z
	.object({
		organizationId: uuidSchema,
		properties: z.object({ total: z.number().int(), active: z.number().int() }),
		rooms: z.object({ total: z.number().int() }),
		beds: z.object({
			total: z.number().int(),
			available: z.number().int(),
			occupied: z.number().int(),
			reserved: z.number().int(),
			outOfService: z.number().int(),
			occupancyPercent: z.number(),
		}),
		residents: z.object({ total: z.number().int() }),
		applications: z.object({ pending: z.number().int() }),
		stays: z.object({ active: z.number().int(), planned: z.number().int() }),
	})
	.openapi("AdminDashboard");

const residentDashboardSchema = z
	.object({
		organizationId: uuidSchema,
		profile: residentProfileSchema.nullable(),
		latestApplication: z
			.object({
				id: uuidSchema,
				organizationId: uuidSchema,
				requestedPropertyId: uuidSchema.nullable(),
				requestedPropertyName: z.string().nullable(),
				status: z.enum(["pending", "approved", "rejected", "withdrawn"]),
				submittedAt: z.string(),
				reviewedAt: z.string().nullable(),
				rejectionReason: z.string().nullable(),
			})
			.nullable(),
		activeStay: staySchema.nullable(),
		nextPlannedStay: staySchema.nullable(),
		property: z
			.object({
				id: uuidSchema,
				name: z.string(),
				foodIncluded: z.boolean(),
				contactPhone: z.string().nullable(),
			})
			.nullable(),
	})
	.openapi("ResidentDashboard");

export const adminDashboardRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/dashboard/admin",
	tags: ["Dashboard"],
	summary: "Admin dashboard counts",
	description: "owner/admin/staff. Tenant-scoped aggregate counts.",
	request: { params: organizationParamsSchema },
	responses: {
		200: jsonResponse("Dashboard", adminDashboardSchema),
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

export const residentDashboardRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/dashboard/resident",
	tags: ["Dashboard"],
	summary: "Resident dashboard",
	description: "Any active member. Returns only the caller's own profile, application, and stays.",
	request: { params: organizationParamsSchema },
	responses: {
		200: jsonResponse("Dashboard", residentDashboardSchema),
		401: errorResponses[401],
		403: errorResponses[403],
	},
});
