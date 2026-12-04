import { createRoute, z } from "@hono/zod-openapi";
import { errorResponses, jsonResponse } from "./common.ts";

const outboxItemSchema = z
	.object({
		id: z.string(),
		to: z.string(),
		kind: z.enum(["email_verification", "password_reset"]),
		subject: z.string(),
		token: z.string(),
		createdAt: z.string(),
	})
	.openapi("DevEmailOutboxItem");

export const devEmailOutboxQuerySchema = z.object({
	email: z.string().trim().email().max(254).optional(),
	kind: z.enum(["email_verification", "password_reset"]).optional(),
});

export const devEmailOutboxRoute = createRoute({
	method: "get",
	path: "/api/dev/email-outbox",
	tags: ["Development"],
	summary: "Local email outbox",
	description:
		"Available only when APP_ENV is development or test. Returns in-memory outbound auth emails for local verification and password-reset testing. Never enabled in production.",
	request: {
		query: devEmailOutboxQuerySchema,
	},
	responses: {
		200: jsonResponse(
			"Local outbox messages",
			z
				.object({
					items: z.array(outboxItemSchema),
				})
				.openapi("DevEmailOutboxResponse"),
		),
		404: errorResponses[404],
	},
});
