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

const paymentKindSchema = z.enum(["booking", "security_deposit", "rent", "other"]);
const paymentStatusSchema = z.enum(["pending", "submitted", "paid", "void"]);
const paymentMethodSchema = z.enum(["cash", "upi", "bank_transfer", "card", "online"]);
const periodSchema = z
	.string()
	.regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Expected YYYY-MM")
	.openapi({ example: "2026-12" });

export const paymentSchema = z
	.object({
		id: uuidSchema,
		organizationId: uuidSchema,
		residentProfileId: uuidSchema,
		residentUserId: uuidSchema,
		residentName: z.string(),
		residentEmail: z.string(),
		propertyId: uuidSchema.nullable(),
		propertyName: z.string().nullable(),
		stayId: uuidSchema.nullable(),
		kind: paymentKindSchema,
		description: z.string().nullable(),
		amountMinor: z.number().int(),
		currency: z.string(),
		dueDate: z.string().nullable(),
		period: z.string().nullable(),
		status: paymentStatusSchema,
		overdue: z.boolean(),
		method: paymentMethodSchema.nullable(),
		reference: z.string().nullable(),
		submittedAt: z.string().nullable(),
		paidAt: z.string().nullable(),
		recordedByName: z.string().nullable(),
		reviewNote: z.string().nullable(),
		voidReason: z.string().nullable(),
		createdAt: z.string(),
		updatedAt: z.string(),
	})
	.openapi("Payment");

const paymentListSchema = z
	.object({
		items: z.array(paymentSchema),
		limit: z.number().int(),
		offset: z.number().int(),
	})
	.openapi("PaymentList");

const myPaymentListSchema = z.object({ items: z.array(paymentSchema) }).openapi("MyPaymentList");

const paymentSummarySchema = z
	.object({
		currency: z.string(),
		pendingCount: z.number().int(),
		pendingMinor: z.number().int(),
		submittedCount: z.number().int(),
		submittedMinor: z.number().int(),
		overdueCount: z.number().int(),
		overdueMinor: z.number().int(),
		collectedThisMonthMinor: z.number().int(),
	})
	.openapi("PaymentSummary");

const generateRentResponseSchema = z
	.object({
		message: z.string(),
		period: z.string(),
		created: z.number().int(),
		skipped: z.number().int(),
	})
	.openapi("GenerateRentResponse");

const paymentParamsSchema = organizationParamsSchema.extend({
	paymentId: uuidSchema.openapi({ param: { name: "paymentId", in: "path" } }),
});

export const createPaymentBodySchema = z
	.object({
		residentProfileId: uuidSchema,
		kind: paymentKindSchema,
		amountMinor: z.number().int().min(1).max(100_000_000),
		description: z.string().trim().max(200).nullable().optional(),
		dueDate: isoDateSchema.nullable().optional(),
		period: periodSchema.nullable().optional(),
		stayId: uuidSchema.nullable().optional(),
	})
	.openapi("CreatePaymentRequest");

export const recordPaymentBodySchema = z
	.object({
		method: paymentMethodSchema,
		reference: z.string().trim().max(120).nullable().optional(),
		paidAt: z.string().max(40).optional(),
	})
	.openapi("RecordPaymentRequest");

export const submitPaymentBodySchema = z
	.object({
		method: paymentMethodSchema,
		reference: z.string().trim().min(1).max(120),
	})
	.openapi("SubmitPaymentRequest");

export const rejectPaymentBodySchema = z
	.object({ note: z.string().trim().max(300).nullable().optional() })
	.openapi("RejectPaymentRequest");

export const voidPaymentBodySchema = z
	.object({ reason: z.string().trim().min(1).max(300) })
	.openapi("VoidPaymentRequest");

export const generateRentBodySchema = z
	.object({
		period: periodSchema,
		dueDate: isoDateSchema.optional(),
		propertyId: uuidSchema.nullable().optional(),
	})
	.openapi("GenerateRentRequest");

const tag = ["Payments"];

export const listPaymentsRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/payments",
	tags: tag,
	summary: "List payments and charges",
	description: "owner/admin/staff. Submitted claims sort first so they are confirmed promptly.",
	request: {
		params: organizationParamsSchema,
		query: paginationQuerySchema.extend({
			status: paymentStatusSchema.optional(),
			kind: paymentKindSchema.optional(),
			residentProfileId: uuidSchema.optional(),
			propertyId: uuidSchema.optional(),
			overdue: z.enum(["true", "false"]).optional(),
		}),
	},
	responses: {
		200: jsonResponse("Payments", paymentListSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

export const paymentSummaryRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/payments/summary",
	tags: tag,
	summary: "Payment totals",
	description: "owner/admin/staff. Pending, submitted, overdue, and collected-this-month totals.",
	request: { params: organizationParamsSchema },
	responses: {
		200: jsonResponse("Summary", paymentSummarySchema),
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

export const listMyPaymentsRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/payments/mine",
	tags: tag,
	summary: "My charges and payments",
	description: "Any active member. Only the caller's own charges are returned.",
	request: { params: organizationParamsSchema },
	responses: {
		200: jsonResponse("My payments", myPaymentListSchema),
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

export const createPaymentRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/payments",
	tags: tag,
	summary: "Create a charge for a resident",
	description: "owner/admin/staff. Creates a pending charge (deposit, booking, rent, or other).",
	request: { params: organizationParamsSchema, body: jsonBody(createPaymentBodySchema) },
	responses: {
		201: jsonResponse("Created charge", paymentSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const generateRentRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/payments/generate-rent",
	tags: tag,
	summary: "Generate monthly rent charges",
	description:
		"owner/admin only. Creates one pending rent charge per active stay in a room with a monthly rent. Safe to re-run: residents already charged for the month are skipped.",
	request: { params: organizationParamsSchema, body: jsonBody(generateRentBodySchema) },
	responses: {
		200: jsonResponse("Generated", generateRentResponseSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

export const recordPaymentRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/payments/{paymentId}/record",
	tags: tag,
	summary: "Record or confirm a payment",
	description:
		"owner/admin/staff. Marks a pending (cash received) or submitted (resident claim) charge as paid.",
	request: { params: paymentParamsSchema, body: jsonBody(recordPaymentBodySchema) },
	responses: {
		200: jsonResponse("Paid", paymentSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const submitPaymentRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/payments/{paymentId}/submit",
	tags: tag,
	summary: "Submit a payment for confirmation",
	description:
		"Resident only, own charge. Used after paying by UPI or bank transfer; staff then confirm it.",
	request: { params: paymentParamsSchema, body: jsonBody(submitPaymentBodySchema) },
	responses: {
		200: jsonResponse("Submitted", paymentSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const rejectPaymentRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/payments/{paymentId}/reject",
	tags: tag,
	summary: "Send a submitted payment back",
	description: "owner/admin/staff. Returns a claimed payment to pending with a note for the resident.",
	request: {
		params: paymentParamsSchema,
		body: {
			required: false,
			content: { "application/json": { schema: rejectPaymentBodySchema } },
		},
	},
	responses: {
		200: jsonResponse("Sent back", paymentSchema),
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});

export const voidPaymentRoute = createRoute({
	method: "post",
	path: "/api/organizations/{organizationId}/payments/{paymentId}/void",
	tags: tag,
	summary: "Void a charge or payment",
	description: "owner/admin only. A reason is required. The row is kept for the audit trail.",
	request: { params: paymentParamsSchema, body: jsonBody(voidPaymentBodySchema) },
	responses: {
		200: jsonResponse("Voided", paymentSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});
