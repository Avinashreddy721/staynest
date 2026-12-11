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
import { paymentSchema } from "./payments.ts";
import { staySchema } from "./stays.ts";

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullable()
		.optional()
		.transform((value) => (value ? value : null));

/** Optional applicant details accepted by every way of applying. */
export const applicationDetailsBodyShape = {
	phone: optionalText(30),
	desiredMoveInDate: isoDateSchema.nullable().optional(),
	preferredSharing: z.number().int().min(1).max(6).nullable().optional(),
	occupation: optionalText(120),
	emergencyContactName: optionalText(120),
	emergencyContactPhone: optionalText(30),
	notes: optionalText(1000),
};

const applicationDetailsResponseShape = {
	phone: z.string().nullable(),
	desiredMoveInDate: z.string().nullable(),
	preferredSharing: z.number().int().nullable(),
	occupation: z.string().nullable(),
	emergencyContactName: z.string().nullable(),
	emergencyContactPhone: z.string().nullable(),
	notes: z.string().nullable(),
};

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
		...applicationDetailsResponseShape,
	})
	.openapi("ResidentApplication");

const residentApplicationListSchema = z
	.object({
		items: z.array(residentApplicationSchema),
		limit: z.number().int(),
		offset: z.number().int(),
	})
	.openapi("ResidentApplicationList");

export const myApplicationSchema = z
	.object({
		id: uuidSchema,
		organizationId: uuidSchema,
		organizationName: z.string(),
		requestedPropertyId: uuidSchema.nullable(),
		requestedPropertyName: z.string().nullable(),
		status: applicationStatusSchema,
		submittedAt: z.string(),
		reviewedAt: z.string().nullable(),
		rejectionReason: z.string().nullable(),
		...applicationDetailsResponseShape,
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
		stay: staySchema.nullable(),
		charges: z.array(paymentSchema),
		reservationWarning: z.string().nullable(),
	})
	.openapi("ApproveApplicationResponse");

export const approveApplicationBodySchema = z
	.object({
		bedId: uuidSchema.nullable().optional(),
		startDate: isoDateSchema.nullable().optional(),
	})
	.openapi("ApproveApplicationRequest");

export const submitApplicationBodySchema = z
	.object({
		requestedPropertyId: uuidSchema.nullable().optional(),
		...applicationDetailsBodyShape,
	})
	.openapi("SubmitApplicationRequest");

const withdrawResponseSchema = z
	.object({ message: z.string(), application: myApplicationSchema })
	.openapi("WithdrawApplicationResponse");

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
		"owner/admin only. Requires a verified applicant email. Atomically marks the application approved, creates the resident membership, and creates the resident profile. Optionally pass a bedId to reserve that bed (planned stay) and create the security deposit and first-month rent charges from the room prices.",
	request: {
		params: applicationParamsSchema,
		body: {
			required: false,
			content: { "application/json": { schema: approveApplicationBodySchema } },
		},
	},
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


export const submitResidentApplicationRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/resident-applications",
	tags: tag,
	summary: "Apply to a hostel business (signed-in user)",
	description:
		"Any authenticated user can apply to another organization or property without creating a new account. Fails if they are already a member or already have a pending application there.",
	request: { params: organizationParamsSchema, body: jsonBody(submitApplicationBodySchema) },
	responses: {
		201: jsonResponse("Application submitted", withdrawResponseSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		409: errorResponses[409],
	},
});

export const withdrawResidentApplicationRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/resident-applications/{applicationId}/withdraw",
	tags: tag,
	summary: "Withdraw my pending application",
	description: "Only the applicant, only while pending.",
	request: { params: applicationParamsSchema },
	responses: {
		200: jsonResponse("Withdrawn", withdrawResponseSchema),
		401: errorResponses[401],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const listMyApplicationsAcrossRoute = createRoute({
	method: "get",
	path: "/api/me/applications",
	tags: tag,
	summary: "All my applications across hostel businesses",
	responses: {
		200: jsonResponse("My applications", myApplicationListSchema),
		401: errorResponses[401],
	},
});
