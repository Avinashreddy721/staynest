import { createRoute, z } from "@hono/zod-openapi";
import {
	errorResponses,
	jsonResponse,
	organizationParamsSchema,
	paginationQuerySchema,
	uuidSchema,
} from "./common.ts";

const applicationStatusSchema = z.enum(["pending", "approved", "rejected", "withdrawn"]);

export const residentApplicationSchema = z
	.object({
		id: uuidSchema,
		organizationId: uuidSchema,
		userId: uuidSchema,
		applicantName: z.string(),
		applicantEmail: z.string(),
		applicantPhone: z.string().nullable(),
		applicantEmailVerified: z.boolean(),
		requestedPropertyId: uuidSchema.nullable(),
		requestedPropertyName: z.string().nullable(),
		status: applicationStatusSchema,
		submittedAt: z.string(),
		reviewedByUserId: uuidSchema.nullable(),
		reviewedByName: z.string().nullable(),
		reviewedAt: z.string().nullable(),
		rejectionReason: z.string().nullable(),
	})
	.openapi("ResidentApplication");

const residentApplicationListSchema = z
	.object({
		items: z.array(residentApplicationSchema),
		limit: z.number().int(),
		offset: z.number().int(),
	})
	.openapi("ResidentApplicationList");

const myApplicationSchema = z
	.object({
		id: uuidSchema,
		organizationId: uuidSchema,
		requestedPropertyId: uuidSchema.nullable(),
		requestedPropertyName: z.string().nullable(),
		status: applicationStatusSchema,
		submittedAt: z.string(),
		reviewedAt: z.string().nullable(),
		rejectionReason: z.string().nullable(),
	})
	.openapi("MyApplication");

export const myApplicationListSchema = z
	.object({ items: z.array(myApplicationSchema) })
	.openapi("MyApplicationList");

const approveResponseSchema = z
	.object({
		message: z.string(),
		application: residentApplicationSchema,
		residentProfileId: uuidSchema,
	})
	.openapi("ApproveApplicationResponse");

const rejectResponseSchema = z
	.object({
		message: z.string(),
		application: residentApplicationSchema,
	})
	.openapi("RejectApplicationResponse");

const applicationParamsSchema = organizationParamsSchema.extend({
	applicationId: uuidSchema.openapi({ param: { name: "applicationId", in: "path" } }),
});

export const rejectApplicationBodySchema = z
	.object({
		reason: z.string().trim().max(500).nullable().optional(),
	})
	.openapi("RejectApplicationRequest");

const tag = ["Resident applications"];

export const listResidentApplicationsRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/resident-applications",
	tags: tag,
	summary: "List resident applications",
	description: "owner/admin/staff. Staff can view but not approve or reject.",
	request: {
		params: organizationParamsSchema,
		query: paginationQuerySchema.extend({ status: applicationStatusSchema.optional() }),
	},
	responses: {
		200: jsonResponse("Applications", residentApplicationListSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

// Registered before the `{applicationId}` route so "mine" is never parsed as an id.
export const listMyApplicationsRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/resident-applications/mine",
	tags: tag,
	summary: "My application status",
	description:
		"Any authenticated user. Applicants have no membership until approved, so this only returns the caller's own applications.",
	request: { params: organizationParamsSchema },
	responses: {
		200: jsonResponse("My applications", myApplicationListSchema),
		401: errorResponses[401],
	},
});

export const getResidentApplicationRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/resident-applications/{applicationId}",
	tags: tag,
	summary: "Get a resident application",
	description: "owner/admin/staff.",
	request: { params: applicationParamsSchema },
	responses: {
		200: jsonResponse("Application", residentApplicationSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});

export const approveResidentApplicationRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/resident-applications/{applicationId}/approve",
	tags: tag,
	summary: "Approve a resident application",
	description:
		"owner/admin only. Requires a verified applicant email. Atomically marks the application approved, creates the resident membership, and creates the resident profile.",
	request: { params: applicationParamsSchema },
	responses: {
		200: jsonResponse("Approved", approveResponseSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const rejectResidentApplicationRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/resident-applications/{applicationId}/reject",
	tags: tag,
	summary: "Reject a resident application",
	description: "owner/admin only.",
	request: {
		params: applicationParamsSchema,
		body: {
			required: false,
			content: {
				"application/json": {
					schema: rejectApplicationBodySchema,
				},
			},
		},
	},
	responses: {
		200: jsonResponse("Rejected", rejectResponseSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

