/**
 * CSRF helpers. The Worker issues a readable (non-HttpOnly) double-submit cookie:
 * `sn_csrf` in development and `__Host-sn_csrf` in production. The value is read
 * from document.cookie on demand and never stored anywhere else.
 */

export const CSRF_HEADER_NAME = "X-CSRF-Token";

export const CSRF_COOKIE_NAMES = ["__Host-sn_csrf", "sn_csrf"] as const;

export function parseCookieString(cookieString: string): Record<string, string> {
	const result: Record<string, string> = {};
	if (!cookieString) {
		return result;
	}
	for (const part of cookieString.split(";")) {
		const index = part.indexOf("=");
		if (index === -1) {
			continue;
		}
		const name = part.slice(0, index).trim();
		const raw = part.slice(index + 1).trim();
		if (!name) {
			continue;
		}
		try {
			result[name] = decodeURIComponent(raw);
		} catch {
			result[name] = raw;
		}
	}
	return result;
}

/** Returns the CSRF token from a cookie string, preferring the production cookie name. */
export function readCsrfToken(cookieString?: string): string | null {
	const source =
		cookieString ?? (globalThis as { document?: { cookie?: string } }).document?.cookie ?? "";
	const cookies = parseCookieString(source);
	for (const name of CSRF_COOKIE_NAMES) {
		const value = cookies[name];
		if (value) {
			return value;
		}
	}
	return null;
}
