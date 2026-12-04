import type { MiddlewareHandler } from "hono";
import { resolveAllowedOrigins } from "../config/auth.ts";
import { ForbiddenError } from "../lib/errors.ts";
import type { AppEnv } from "../types/app.ts";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const originGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
	if (SAFE_METHODS.has(c.req.method)) {
		await next();
		return;
	}

	const allowed = resolveAllowedOrigins(c.env.ALLOWED_ORIGINS);
	const origin = c.req.header("Origin");

	// Same-origin browser requests always send Origin for POST in modern browsers.
	// Non-browser clients in tests must supply an allowed Origin.
	if (!origin || !allowed.includes(origin)) {
		throw new ForbiddenError("Invalid request origin");
	}

	await next();
};
