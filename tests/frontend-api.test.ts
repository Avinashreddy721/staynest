import { describe, expect, it } from "vitest";
import { homePathFor, isStaffishRole, pickActiveMembership } from "../src/auth/roles.ts";
import { ApiError, parseApiError } from "../src/lib/api-errors.ts";
import { parseCookieString, readCsrfToken } from "../src/lib/csrf.ts";

describe("csrf cookie parsing", () => {
	it("reads the development cookie", () => {
		expect(readCsrfToken("theme=dark; sn_csrf=abc123; other=1")).toBe("abc123");
	});

	it("prefers the production __Host- cookie", () => {
		expect(readCsrfToken("sn_csrf=dev; __Host-sn_csrf=prod")).toBe("prod");
	});

	it("decodes URI-encoded values", () => {
		expect(readCsrfToken("sn_csrf=a%2Fb%3D")).toBe("a/b=");
	});

	it("returns null when no CSRF cookie is present", () => {
		expect(readCsrfToken("sn_session=hidden")).toBeNull();
		expect(readCsrfToken("")).toBeNull();
	});

	it("ignores malformed cookie parts", () => {
		expect(parseCookieString("novalue; =x; a=1")).toEqual({ a: "1" });
	});
});

describe("api error parsing", () => {
	it("uses the Worker message shape", () => {
		const error = parseApiError(403, { message: "CSRF token missing" });
		expect(error).toBeInstanceOf(ApiError);
		expect(error.status).toBe(403);
		expect(error.message).toBe("CSRF token missing");
	});

	it("extracts field errors from Zod issues", () => {
		const error = parseApiError(400, {
			success: false,
			error: {
				name: "ZodError",
				message: JSON.stringify([
					{ code: "custom", path: ["confirmPassword"], message: "Passwords do not match" },
				]),
			},
		});
		expect(error.message).toBe("confirmPassword: Passwords do not match");
		expect(error.fieldErrors).toEqual({ confirmPassword: "Passwords do not match" });
	});

	it("summarises multiple issues", () => {
		const error = parseApiError(400, {
			success: false,
			error: {
				issues: [
					{ path: ["email"], message: "Invalid email" },
					{ path: ["password"], message: "Too short" },
				],
			},
		});
		expect(error.message).toBe("Please check the highlighted fields.");
		expect(error.fieldErrors).toEqual({ email: "Invalid email", password: "Too short" });
	});

	it("falls back to friendly messages", () => {
		expect(parseApiError(429, null).message).toContain("Too many attempts");
		expect(parseApiError(500, null).message).toContain("Something went wrong");
		expect(parseApiError(404, null, "Not Found").message).toBe("Not Found");
	});
});

describe("membership helpers", () => {
	const memberships = [
		{ organizationId: "a", organizationName: "A", organizationSlug: "a", role: "resident", status: "active" },
		{ organizationId: "b", organizationName: "B", organizationSlug: "b", role: "staff", status: "active" },
		{ organizationId: "c", organizationName: "C", organizationSlug: "c", role: "owner", status: "suspended" },
	] as const;

	it("classifies staffish roles", () => {
		expect(isStaffishRole("owner")).toBe(true);
		expect(isStaffishRole("admin")).toBe(true);
		expect(isStaffishRole("staff")).toBe(true);
		expect(isStaffishRole("resident")).toBe(false);
	});

	it("prefers an active staffish membership and skips suspended ones", () => {
		expect(pickActiveMembership(memberships)?.organizationId).toBe("b");
		expect(pickActiveMembership(memberships, "a")?.organizationId).toBe("a");
		expect(pickActiveMembership(memberships, "c")?.organizationId).toBe("b");
	});

	it("chooses the right home path", () => {
		expect(homePathFor(memberships)).toBe("/admin");
		expect(homePathFor([memberships[0]])).toBe("/resident");
		expect(homePathFor([])).toBe("/applicant");
	});
});
