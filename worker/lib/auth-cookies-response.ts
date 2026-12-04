import type { Context } from "hono";
import { generateToken } from "./crypto.ts";
import {
	clearCsrfCookie,
	clearSessionCookie,
	createCsrfCookie,
	createSessionCookie,
} from "./cookies.ts";
import type { AppEnv } from "../types/app.ts";
import { appEnvFromBindings, sessionTtlFromEnv } from "../services/session-service.ts";

export function issueSessionCookies(
	c: Context<AppEnv>,
	rawSessionToken: string,
): string {
	const appEnv = appEnvFromBindings(c.env);
	const ttl = sessionTtlFromEnv(c.env);
	const csrfToken = generateToken(32);
	c.header("Set-Cookie", createSessionCookie(rawSessionToken, appEnv, ttl), {
		append: true,
	});
	c.header("Set-Cookie", createCsrfCookie(csrfToken, appEnv, ttl), {
		append: true,
	});
	return csrfToken;
}

export function clearAuthCookies(c: Context<AppEnv>): void {
	const appEnv = appEnvFromBindings(c.env);
	c.header("Set-Cookie", clearSessionCookie(appEnv), { append: true });
	c.header("Set-Cookie", clearCsrfCookie(appEnv), { append: true });
}
