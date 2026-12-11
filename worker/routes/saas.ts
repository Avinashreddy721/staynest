import { createRoute, z } from "@hono/zod-openapi";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../config/auth.ts";
import { authUserSchema } from "./auth.ts";
import {
	errorResponses,
	jsonBody,
	jsonResponse,
	organizationParamsSchema,
	uuidSchema,
} from "./common.ts";

const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

const slugSchema = z
	.string()
	.trim()
	.toLowerCase()
	.min(3)
	.max(64)
	.regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens");

const planSchema = z
	.object({
		id: z.string(),
		name: z.string(),
		description: z.string().nullable(),
		maxProperties: z.number().int(),
		maxBeds: z.number().int(),
		priceMinor: z.number().int(),
		currency: z.string(),
		trialDays: z.number().int(),
	})
	.openapi("Plan");

const planListSchema = z.object({ items: z.array(planSchema) }).openapi("PlanList");

export const subscriptionSchema = z
	.object({
		organizationId: uuidSchema,
		planId: z.string().nullable(),
		planName: z.string(),
		status: z.enum(["trialing", "active", "past_due", "cancelled", "expired"]),
		entitled: z.boolean(),
		trialEndsAt: z.string().nullable(),
		currentPeriodEnd: z.string().nullable(),
		limits: z.object({
			maxProperties: z.number().int().nullable(),
			maxBeds: z.number().int().nullable(),
		}),
		usage: z.object({ properties: z.number().int(), beds: z.number().int() }),
		priceMinor: z.number().int(),
		currency: z.string(),
	})
	.openapi("Subscription");

const organizationSummarySchema = z.object({
	id: uuidSchema,
	name: z.string(),
	slug: z.string(),
});

export const signupOrganizationBodySchema = z
	.object({
		organizationName: z.string().trim().min(2).max(120),
		organizationSlug: slugSchema,
		fullName: z.string().trim().min(1).max(120),
		email: z.string().trim().email().max(254),
		password: passwordSchema,
		confirmPassword: passwordSchema,
	})
	.superRefine((value, ctx) => {
		if (value.password !== value.confirmPassword) {
			ctx.addIssue({
				code: "custom",
				message: "Passwords do not match",
				path: ["confirmPassword"],
			});
		}
	})
	.openapi("SignupOrganizationRequest");

const signupResponseSchema = z
	.object({
		message: z.string(),
		organization: organizationSummarySchema,
		user: authUserSchema,
	})
	.openapi("SignupOrganizationResponse");

export const createOrganizationBodySchema = z
	.object({
		organizationName: z.string().trim().min(2).max(120),
		organizationSlug: slugSchema,
	})
	.openapi("CreateOrganizationRequest");

const createOrganizationResponseSchema = z
	.object({ message: z.string(), organization: organizationSummarySchema })
	.openapi("CreateOrganizationResponse");

export const operatorSubscriptionBodySchema = z
	.object({
		planId: z.string().min(1).max(40),
		status: z.enum(["trialing", "active", "past_due", "cancelled"]),
		trialEndsAt: z.string().max(40).nullable().optional(),
		currentPeriodEnd: z.string().max(40).nullable().optional(),
		periodDays: z.number().int().min(1).max(3660).optional(),
		billingNote: z.string().trim().max(500).nullable().optional(),
	})
	.openapi("OperatorSubscriptionRequest");

const tags = ["Subscriptions"];

export const listPlansRoute = createRoute({
	method: "get",
	path: "/api/plans",
	tags,
	summary: "Public subscription plans",
	responses: { 200: jsonResponse("Plans", planListSchema) },
});

export const signupOrganizationRoute = createRoute({
	method: "post",
	path: "/api/signup/organization",
	tags,
	summary: "Start a free trial as a hostel business owner",
	description:
		"Creates the owner account, a new organization, and a trial subscription in one step, and signs the owner in. The owner's email still needs verification for password recovery.",
	request: { body: jsonBody(signupOrganizationBodySchema) },
	responses: {
		201: jsonResponse("Organization created", signupResponseSchema),
		400: errorResponses[400],
		403: errorResponses[403],
		409: errorResponses[409],
	},
});

export const createOrganizationRoute = createRoute({
	method: "post",
	path: "/api/organizations",
	tags,
	summary: "Create another hostel business (signed-in user)",
	description: "The caller becomes its owner and starts a trial.",
	request: { body: jsonBody(createOrganizationBodySchema) },
	responses: {
		201: jsonResponse("Organization created", createOrganizationResponseSchema),
		400: errorResponses[400],
		401: errorResponses[401],
		409: errorResponses[409],
	},
});

export const getSubscriptionRoute = createRoute({
	method: "get",
	path: "/api/organizations/{organizationId}/subscription",
	tags,
	summary: "Plan, status, limits, and usage",
	description: "owner/admin/staff.",
	request: { params: organizationParamsSchema },
	responses: {
		200: jsonResponse("Subscription", subscriptionSchema),
		401: errorResponses[401],
		403: errorResponses[403],
	},
});

export const operatorSetSubscriptionRoute = createRoute({
	method: "put",
	path: "/api/platform/organizations/{organizationId}/subscription",
	tags,
	summary: "Operator: activate or change an organization's plan",
	description:
		"Platform operator only. Requires the PLATFORM_ADMIN_SECRET in the X-Platform-Secret header; returns 404 when the secret is not configured. Use after collecting payment outside the app.",
	request: {
		params: organizationParamsSchema,
		body: jsonBody(operatorSubscriptionBodySchema),
	},
	responses: {
		200: jsonResponse("Subscription updated", subscriptionSchema),
		400: errorResponses[400],
		403: errorResponses[403],
		404: errorResponses[404],
	},
});
