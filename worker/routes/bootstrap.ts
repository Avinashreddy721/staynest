import { createRoute, z } from "@hono/zod-openapi";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../config/auth.ts";
import { errorResponses, jsonBody, jsonResponse, uuidSchema } from "./common.ts";

const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

export const firstOwnerBodySchema = z
	.object({
		secret: z.string().min(1).max(256),
		organizationName: z.string().trim().min(1).max(120),
		organizationSlug: z
			.string()
			.trim()
			.toLowerCase()
			.min(1)
			.max(64)
			.regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens"),
		fullName: z.string().trim().min(1).max(120),
		email: z.string().trim().toLowerCase().email().max(254),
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
	.openapi("FirstOwnerRequest");

const firstOwnerResponseSchema = z
	.object({
		message: z.string(),
		organization: z.object({
			id: uuidSchema,
			name: z.string(),
			slug: z.string(),
		}),
		user: z.object({
			id: uuidSchema,
			email: z.string(),
			fullName: z.string(),
		}),
	})
	.openapi("FirstOwnerResponse");

export const firstOwnerRoute = createRoute({
	method: "post",
	path: "/api/bootstrap/first-owner",
	tags: ["Bootstrap"],
	summary: "Create the first organization and owner",
	description:
		"One-time setup. Requires BOOTSTRAP_SECRET to be configured and matched, and no organizations to exist. Returns 404 when bootstrap is not configured and 409 once an organization exists.",
	request: { body: jsonBody(firstOwnerBodySchema) },
	responses: {
		201: jsonResponse("First owner created", firstOwnerResponseSchema),
		400: errorResponses[400],
		403: errorResponses[403],
		404: errorResponses[404],
		409: errorResponses[409],
	},
});
