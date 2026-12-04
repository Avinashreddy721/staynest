/** Pure error types and parsing for API responses (no DOM access, easy to unit test). */

export type FieldErrors = Record<string, string>;

export class ApiError extends Error {
	readonly status: number;
	readonly fieldErrors: FieldErrors;

	constructor(message: string, status: number, fieldErrors: FieldErrors = {}) {
		super(message);
		this.name = "ApiError";
		this.status = status;
		this.fieldErrors = fieldErrors;
	}
}

type ZodIssueLike = { path?: unknown; message?: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function issuesFrom(value: unknown): ZodIssueLike[] | null {
	if (Array.isArray(value)) {
		return value.filter(isRecord);
	}
	if (typeof value === "string") {
		try {
			const parsed: unknown = JSON.parse(value);
			if (Array.isArray(parsed)) {
				return parsed.filter(isRecord);
			}
		} catch {
			return null;
		}
	}
	return null;
}

function extractIssues(body: Record<string, unknown>): ZodIssueLike[] | null {
	const error = body.error;
	if (isRecord(error)) {
		return issuesFrom(error.issues) ?? issuesFrom(error.message);
	}
	return null;
}

/**
 * Turns an error response body into a user-facing message plus per-field messages.
 * Handles the Worker's `{ message }` shape and Zod validation failures
 * (`{ success: false, error: { issues | message } }`).
 */
export function parseApiError(status: number, body: unknown, statusText = ""): ApiError {
	if (isRecord(body)) {
		if (typeof body.message === "string" && body.message.length > 0) {
			return new ApiError(body.message, status);
		}

		const issues = extractIssues(body);
		if (issues && issues.length > 0) {
			const fieldErrors: FieldErrors = {};
			const messages: string[] = [];
			for (const issue of issues) {
				const message = typeof issue.message === "string" ? issue.message : "Invalid value";
				const path = Array.isArray(issue.path)
					? issue.path.map((segment) => String(segment)).join(".")
					: "";
				if (path && !(path in fieldErrors)) {
					fieldErrors[path] = message;
				}
				messages.push(path ? `${path}: ${message}` : message);
			}
			return new ApiError(
				messages.length === 1 ? messages[0] : "Please check the highlighted fields.",
				status,
				fieldErrors,
			);
		}
	}

	if (status === 429) {
		return new ApiError("Too many attempts. Please wait a few minutes and try again.", status);
	}
	if (status >= 500) {
		return new ApiError("Something went wrong on our side. Please try again.", status);
	}
	return new ApiError(statusText || `Request failed (${status})`, status);
}

export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
	if (error instanceof Error && error.message) {
		return error.message;
	}
	return fallback;
}

export function fieldErrorsOf(error: unknown): FieldErrors {
	return error instanceof ApiError ? error.fieldErrors : {};
}
