import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types/app.ts";

/**
 * For POST routes whose JSON body is optional (e.g. reject with no reason).
 *
 * Browsers and fetch wrappers often send `Content-Type: application/json` with
 * an empty body, which the OpenAPI validator would reject as malformed JSON.
 * When the body is empty, drop the Content-Type header so the optional-body
 * validator treats the request as having no body. Non-empty bodies are left
 * untouched and still validated strictly.
 */
export const optionalJsonBody: MiddlewareHandler<AppEnv> = async (c, next) => {
	const contentType = c.req.header("Content-Type");
	if (contentType && contentType.toLowerCase().includes("json")) {
		const text = await c.req.raw.clone().text();
		if (text.trim().length === 0) {
			const headers = new Headers(c.req.raw.headers);
			headers.delete("Content-Type");
			headers.delete("Content-Length");
			c.req.raw = new Request(c.req.raw.url, {
				method: c.req.raw.method,
				headers,
			});
		}
	}
	await next();
};
