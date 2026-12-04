import { z } from "@hono/zod-openapi";
import { isValidIsoDate } from "../lib/dates.ts";

/** Shared OpenAPI building blocks for the domain routes. */

export const apiErrorSchema = z
	.object({
		message: z.string(),
	})
	.openapi("ApiError");

export const actionMessageSchema = z
	.object({
		message: z.string(),
	})
	.openapi("ActionMessage");

const errorContent = {
	content: {
		"application/json": {
			schema: apiErrorSchema,
		},
	},
};

/** Documented error responses. Errors are thrown as AppError and rendered by handleError. */
export const errorResponses = {
	400: { description: "Validation failed", ...errorContent },
	401: { description: "Not authenticated", ...errorContent },
	403: { description: "Forbidden", ...errorContent },
	404: { description: "Not found", ...errorContent },
	409: { description: "Conflict with current state", ...errorContent },
} as const;

export const uuidSchema = z.string().uuid();

export const organizationParamsSchema = z.object({
	organizationId: uuidSchema.openapi({ param: { name: "organizationId", in: "path" } }),
});

export const paginationQuerySchema = z.object({
	limit: z.coerce.number().int().min(1).max(100).default(50),
	offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

/** Real calendar date, YYYY-MM-DD. */
export const isoDateSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD")
	.refine(isValidIsoDate, "Must be a valid calendar date")
	.openapi({ example: "2026-12-01" });

export function jsonBody<T extends z.ZodType>(schema: T) {
	return {
		required: true as const,
		content: {
			"application/json": {
				schema,
			},
		},
	};
}

export function jsonResponse<T extends z.ZodType>(description: string, schema: T) {
	return {
		description,
		content: {
			"application/json": {
				schema,
			},
		},
	};
}

/** PATCH bodies must change at least one field. */
export function atLeastOneField(value: Record<string, unknown>): boolean {
	return Object.values(value).some((entry) => entry !== undefined);
}
