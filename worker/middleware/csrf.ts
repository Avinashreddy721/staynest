import type { MiddlewareHandler } from "hono";
import { CSRF_HEADER_NAME } from "../config/auth.ts";
import { readAuthCookies } from "../lib/cookies.ts";
import { timingSafeEqualString } from "../lib/crypto.ts";
import { ForbiddenError } from "../lib/errors.ts";
import { appEnvFromBindings } from "../services/session-service.ts";
import type { AppEnv } from "../types/app.ts";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Double-submit CSRF for cookie-authenticated state changes.
 * Public unauthenticated auth endpoints skip this check.
 */
export const csrfGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
	if (SAFE_METHODS.has(c.req.method)) {
		await next();
		return;
	}

	const appEnv = appEnvFromBindings(c.env);
	const cookies = readAuthCookies(c.req.header("Cookie"), appEnv);
	const hasSessionCookie = Boolean(cookies.session);

	if (!hasSessionCookie) {
		await next();
		return;
	}

	const headerToken = c.req.header(CSRF_HEADER_NAME);
	const cookieToken = cookies.csrf;

	if (!headerToken || !cookieToken) {
		throw new ForbiddenError("CSRF token missing");
	}

	const matches = await timingSafeEqualString(headerToken, cookieToken);
	if (!matches) {
		throw new ForbiddenError("CSRF token mismatch");
	}

	c.set("csrfToken", cookieToken);
	await next();
};
