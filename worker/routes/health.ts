import { createRoute, z } from "@hono/zod-openapi";
import { applicationName } from "../../shared/types/health.ts";

export const healthResponseSchema = z
	.object({
		status: z.literal("ok"),
		application: z.literal(applicationName),
	})
	.openapi("HealthResponse");

export const healthRoute = createRoute({
	method: "get",
	path: "/api/health",
	tags: ["System"],
	summary: "Application health",
	description: "Reports that the StayNest API is reachable.",
	responses: {
		200: {
			description: "StayNest API is reachable",
			content: {
				"application/json": {
					schema: healthResponseSchema,
				},
			},
		},
	},
});
