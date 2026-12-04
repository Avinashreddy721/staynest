import { env } from "cloudflare:workers";
import { cookieNamesForEnv } from "../worker/config/auth.ts";
import { parseCookies } from "../worker/lib/cookies.ts";

export const TEST_ORIGIN = "http://localhost:5173";

export const orgId = "11111111-1111-4111-8111-111111111111";
export const propertyId = "55555555-5555-4555-8555-555555555555";
export const ownerUserId = "33333333-3333-4333-8333-333333333333";
export const ownerMemberId = "44444444-4444-4444-8444-444444444444";

export async function seedOrganizationFixture(): Promise<void> {
	await env.DB.prepare("INSERT INTO organizations (id, name, slug) VALUES (?, ?, ?)")
		.bind(orgId, "StayNest Demo", "staynest-demo")
		.run();
	await env.DB.prepare("INSERT INTO users (id, email, full_name, email_verified_at) VALUES (?, ?, ?, ?)")
		.bind(ownerUserId, "owner@example.com", "Asha Rao", "2026-01-01T00:00:00.000Z")
		.run();
	await env.DB.prepare(
		"INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES (?, ?, ?, ?)",
	)
		.bind(ownerMemberId, orgId, ownerUserId, "owner")
		.run();
	await env.DB.prepare(
		"INSERT INTO properties (id, organization_id, name, code, accommodation_gender, country_code) VALUES (?, ?, ?, ?, ?, ?)",
	)
		.bind(propertyId, orgId, "Main PG", "main", "women", "IN")
		.run();
}

export function jsonHeaders(extra: HeadersInit = {}): HeadersInit {
	return {
		Origin: TEST_ORIGIN,
		"Content-Type": "application/json",
		...extra,
	};
}

export function readSetCookies(response: Response): string[] {
	const headers = response.headers as Headers & {
		getSetCookie?: () => string[];
	};
	if (typeof headers.getSetCookie === "function") {
		return headers.getSetCookie();
	}
	const single = response.headers.get("Set-Cookie");
	return single ? [single] : [];
}

export function sessionJarFromResponse(response: Response): {
	cookieHeader: string;
	csrfToken: string | undefined;
} {
	const names = cookieNamesForEnv("test");
	const parts = readSetCookies(response);
	const merged: Record<string, string> = {};
	for (const part of parts) {
		Object.assign(merged, parseCookies(part.split(";")[0]));
	}
	const cookieHeader = Object.entries(merged)
		.map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
		.join("; ");
	return {
		cookieHeader,
		csrfToken: merged[names.csrf],
	};
}

export async function registerResident(
	app: { request: typeof import("../worker/app.ts").app.request },
	input: {
		email: string;
		password?: string;
		fullName?: string;
		organizationId?: string;
		requestedPropertyId?: string | null;
	},
) {
	return app.request(
		"/api/auth/register",
		{
			method: "POST",
			headers: jsonHeaders(),
			body: JSON.stringify({
				fullName: input.fullName ?? "Ravi Kumar",
				email: input.email,
				password: input.password ?? "Password1",
				confirmPassword: input.password ?? "Password1",
				organizationId: input.organizationId ?? orgId,
				requestedPropertyId:
					input.requestedPropertyId === undefined ? propertyId : input.requestedPropertyId,
			}),
		},
		env,
	);
}
