import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { AppError } from "../lib/errors.ts";

export const handleError: ErrorHandler = (error, c) => {
	if (error instanceof AppError) {
		const status = error.status as 400 | 401 | 402 | 403 | 404 | 409 | 429 | 503;
		return c.json({ message: error.message }, status);
	}

	if (error instanceof HTTPException) {
		return error.getResponse();
	}

	console.error(
		JSON.stringify({
			message: "request failed",
			method: c.req.method,
			path: c.req.path,
			error: error.message,
		}),
	);

	return c.json({ message: "Internal Server Error" }, 500);
};
