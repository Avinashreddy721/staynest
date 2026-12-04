/** Authentication and session configuration for StayNest. */

export const PASSWORD_ALGORITHM_V1 = "pbkdf2-sha256-v1" as const;

/**
 * PBKDF2-HMAC-SHA-256 parameters for `pbkdf2-sha256-v1`.
 *
 * Iteration count balances Workers CPU cost against offline attack resistance.
 * Native Web Crypto keeps 100_000 iterations practical on Workers; raise via a
 * new algorithm version (v2) when upgrading, and verify hashes on login.
 */
export const PASSWORD_PARAMS_V1 = {
	name: "PBKDF2",
	hash: "SHA-256",
	iterations: 100_000,
	saltBytes: 16,
	derivedKeyBits: 256,
} as const;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** Raw session/token byte length before hex encoding (32 bytes = 64 hex chars). */
export const AUTH_TOKEN_BYTES = 32;

/** Email verification token lifetime. */
export const EMAIL_VERIFICATION_TTL_SECONDS = 60 * 60 * 24;

/** Password reset token lifetime. */
export const PASSWORD_RESET_TTL_SECONDS = 60 * 60;

/** Default session lifetime: seven days. Overridable via SESSION_TTL_SECONDS. */
export const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export const CSRF_HEADER_NAME = "X-CSRF-Token";

export const COOKIE_NAMES = {
	production: {
		session: "__Host-sn_session",
		csrf: "__Host-sn_csrf",
	},
	development: {
		session: "sn_session",
		csrf: "sn_csrf",
	},
} as const;

export const RATE_LIMITS = {
	register: { limit: 5, windowSeconds: 60 * 15 },
	login: { limit: 10, windowSeconds: 60 * 15 },
	verifyEmail: { limit: 10, windowSeconds: 60 * 15 },
	resendVerification: { limit: 5, windowSeconds: 60 * 15 },
	forgotPassword: { limit: 5, windowSeconds: 60 * 15 },
	resetPassword: { limit: 10, windowSeconds: 60 * 15 },
} as const;

export type AppEnvironmentName = "production" | "development" | "test";

export function resolveAppEnv(value: string | undefined): AppEnvironmentName {
	if (value === "production" || value === "test") {
		return value;
	}
	return "development";
}

export function resolveSessionTtlSeconds(value: string | undefined): number {
	if (!value) {
		return DEFAULT_SESSION_TTL_SECONDS;
	}
	const parsed = Number.parseInt(value, 10);
	if (!Number.isFinite(parsed) || parsed <= 0) {
		return DEFAULT_SESSION_TTL_SECONDS;
	}
	return parsed;
}

export function resolveAllowedOrigins(value: string | undefined): string[] {
	if (!value || value.trim().length === 0) {
		return ["http://localhost:5173"];
	}
	return value
		.split(",")
		.map((origin) => origin.trim())
		.filter((origin) => origin.length > 0);
}

export function cookieNamesForEnv(appEnv: AppEnvironmentName) {
	return appEnv === "production" ? COOKIE_NAMES.production : COOKIE_NAMES.development;
}
