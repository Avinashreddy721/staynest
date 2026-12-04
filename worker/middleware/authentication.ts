import type { MiddlewareHandler } from "hono";
import { readAuthCookies } from "../lib/cookies.ts";
import { UnauthorizedError } from "../lib/errors.ts";
import {
	appEnvFromBindings,
	resolveSessionFromToken,
} from "../services/session-service.ts";
import type { AppEnv } from "../types/app.ts";

export const optionalAuthentication: MiddlewareHandler<AppEnv> = async (c, next) => {
	const appEnv = appEnvFromBindings(c.env);
	c.set("appEnv", appEnv);
	c.set("authUser", null);
	c.set("authSession", null);
	c.set("csrfToken", null);

	const cookies = readAuthCookies(c.req.header("Cookie"), appEnv);
	if (!cookies.session) {
		await next();
		return;
	}

	try {
		const authenticated = await resolveSessionFromToken(c.env.DB, cookies.session);
		c.set("authUser", authenticated.user);
		c.set("authSession", authenticated.session);
		c.set("csrfToken", cookies.csrf ?? null);
	} catch {
		c.set("authUser", null);
		c.set("authSession", null);
	}

	await next();
};

export const requireAuthentication: MiddlewareHandler<AppEnv> = async (c, next) => {
	const user = c.get("authUser");
	const session = c.get("authSession");
	if (!user || !session) {
		throw new UnauthorizedError();
	}
	await next();
};
