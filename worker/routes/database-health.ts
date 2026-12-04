import { createRoute, z } from "@hono/zod-openapi";

export const databaseHealthResponseSchema = z
	.object({
		status: z.literal("ok"),
		database: z.literal("ready"),
	})
	.openapi("DatabaseHealthResponse");

export const databaseUnavailableResponseSchema = z
	.object({
		message: z.literal("Database unavailable"),
	})
	.openapi("DatabaseUnavailableResponse");

export const databaseHealthRoute = createRoute({
	method: "get",
	path: "/api/db/health",
	tags: ["System"],
	summary: "Database connectivity",
	description: "Checks that the Worker can reach D1 and that the required tables exist.",
	responses: {
		200: {
			description: "D1 is reachable and the StayNest schema is present",
			content: {
				"application/json": {
					schema: databaseHealthResponseSchema,
				},
			},
		},
		503: {
			description: "D1 is unreachable or the required schema is missing",
			content: {
				"application/json": {
					schema: databaseUnavailableResponseSchema,
				},
			},
		},
	},
});
