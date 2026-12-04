import type { AppEnvironmentName } from "../config/auth.ts";
import { cookieNamesForEnv } from "../config/auth.ts";

export type CookieJar = {
	session?: string;
	csrf?: string;
};

export function parseCookies(header: string | undefined): Record<string, string> {
	if (!header) {
		return {};
	}
	const cookies: Record<string, string> = {};
	for (const part of header.split(";")) {
		const index = part.indexOf("=");
		if (index === -1) {
			continue;
		}
		const key = part.slice(0, index).trim();
		const value = part.slice(index + 1).trim();
		if (key.length > 0) {
			cookies[key] = decodeURIComponent(value);
		}
	}
	return cookies;
}

export function readAuthCookies(
	cookieHeader: string | undefined,
	appEnv: AppEnvironmentName,
): CookieJar {
	const names = cookieNamesForEnv(appEnv);
	const cookies = parseCookies(cookieHeader);
	return {
		session: cookies[names.session],
		csrf: cookies[names.csrf],
	};
}

function buildCookie(
	name: string,
	value: string,
	options: {
		maxAgeSeconds: number;
		secure: boolean;
		httpOnly: boolean;
		sameSite: "Lax" | "Strict";
	},
): string {
	const parts = [
		`${name}=${encodeURIComponent(value)}`,
		"Path=/",
		`Max-Age=${options.maxAgeSeconds}`,
		`SameSite=${options.sameSite}`,
	];
	if (options.httpOnly) {
		parts.push("HttpOnly");
	}
	if (options.secure) {
		parts.push("Secure");
	}
	return parts.join("; ");
}

export function createSessionCookie(
	token: string,
	appEnv: AppEnvironmentName,
	maxAgeSeconds: number,
): string {
	const names = cookieNamesForEnv(appEnv);
	const secure = appEnv === "production" || appEnv === "development";
	return buildCookie(names.session, token, {
		maxAgeSeconds,
		secure: appEnv === "test" ? false : secure,
		httpOnly: true,
		sameSite: "Lax",
	});
}

export function createCsrfCookie(
	token: string,
	appEnv: AppEnvironmentName,
	maxAgeSeconds: number,
): string {
	const names = cookieNamesForEnv(appEnv);
	const secure = appEnv === "production" || appEnv === "development";
	return buildCookie(names.csrf, token, {
		maxAgeSeconds,
		secure: appEnv === "test" ? false : secure,
		httpOnly: false,
		sameSite: "Lax",
	});
}

export function clearSessionCookie(appEnv: AppEnvironmentName): string {
	const names = cookieNamesForEnv(appEnv);
	return buildCookie(names.session, "", {
		maxAgeSeconds: 0,
		secure: appEnv === "test" ? false : true,
		httpOnly: true,
		sameSite: "Lax",
	});
}

export function clearCsrfCookie(appEnv: AppEnvironmentName): string {
	const names = cookieNamesForEnv(appEnv);
	return buildCookie(names.csrf, "", {
		maxAgeSeconds: 0,
		secure: appEnv === "test" ? false : true,
		httpOnly: false,
		sameSite: "Lax",
	});
}

export function appendSetCookie(headers: Headers, value: string): void {
	headers.append("Set-Cookie", value);
}
