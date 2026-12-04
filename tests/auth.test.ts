import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../worker/app.ts";
import { CSRF_HEADER_NAME } from "../worker/config/auth.ts";
import { sha256Hex } from "../worker/lib/crypto.ts";
import {
	clearLocalEmailOutbox,
	findLatestLocalEmail,
} from "../worker/services/email-service.ts";
import { clearMemoryRateLimits } from "../worker/services/rate-limit-service.ts";
import {
	jsonHeaders,
	orgId,
	propertyId,
	registerResident,
	seedOrganizationFixture,
	sessionJarFromResponse,
	TEST_ORIGIN,
} from "./auth-helpers.ts";

describe("authentication API", { concurrent: false }, () => {
	beforeEach(async () => {
		await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
		await seedOrganizationFixture();
		clearLocalEmailOutbox();
		clearMemoryRateLimits();
	});

	afterEach(async () => {
		await reset();
		clearLocalEmailOutbox();
		clearMemoryRateLimits();
	});

	it("registers a user with a pending application and sends a verification email", async () => {
		const response = await registerResident(app, { email: "resident@example.com" });
		expect(response.status).toBe(201);

		const body = (await response.json()) as {
			message: string;
			user: { email: string; emailVerified: boolean; memberships: unknown[] };
		};
		expect(body.user.email).toBe("resident@example.com");
		expect(body.user.emailVerified).toBe(false);
		expect(body.user.memberships).toEqual([]);

		const application = await env.DB.prepare(
			`SELECT status, organization_id, requested_property_id
			FROM resident_applications
			WHERE user_id = (SELECT id FROM users WHERE email = ?)`,
		)
			.bind("resident@example.com")
			.first<{
				status: string;
				organization_id: string;
				requested_property_id: string;
			}>();
		expect(application).toEqual({
			status: "pending",
			organization_id: orgId,
			requested_property_id: propertyId,
		});

		const membership = await env.DB.prepare(
			"SELECT COUNT(*) AS count FROM organization_memberships WHERE user_id = (SELECT id FROM users WHERE email = ?)",
		)
			.bind("resident@example.com")
			.first<{ count: number }>();
		expect(membership?.count).toBe(0);

		const email = findLatestLocalEmail("resident@example.com", "email_verification");
		expect(email?.token.length).toBeGreaterThan(30);
	});

	it("rejects duplicate email registration", async () => {
		const first = await registerResident(app, { email: "dup@example.com" });
		expect(first.status).toBe(201);
		const second = await registerResident(app, { email: "Dup@example.com" });
		expect(second.status).toBe(409);
		expect(await second.json()).toEqual({ message: "Unable to complete registration" });
	});

	it("rejects invalid registration payloads", async () => {
		const response = await app.request(
			"/api/auth/register",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({
					fullName: "x",
					email: "not-an-email",
					password: "short",
					confirmPassword: "short",
					organizationId: orgId,
				}),
			},
			env,
		);
		expect(response.status).toBe(400);
	});

	it("verifies email once and rejects reuse or expiry", async () => {
		await registerResident(app, { email: "verify@example.com" });
		const mail = findLatestLocalEmail("verify@example.com", "email_verification");
		expect(mail).toBeTruthy();

		const ok = await app.request(
			"/api/auth/verify-email",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ token: mail!.token }),
			},
			env,
		);
		expect(ok.status).toBe(200);

		const user = await env.DB.prepare(
			"SELECT email_verified_at FROM users WHERE email = ?",
		)
			.bind("verify@example.com")
			.first<{ email_verified_at: string | null }>();
		expect(user?.email_verified_at).toBeTruthy();

		const reuse = await app.request(
			"/api/auth/verify-email",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ token: mail!.token }),
			},
			env,
		);
		expect(reuse.status).toBe(400);

		await registerResident(app, { email: "verify2@example.com" });
		const userRow = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
			.bind("verify2@example.com")
			.first<{ id: string }>();

		const consumedAt = await env.DB.prepare(
			"SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS now",
		).first<{ now: string }>();

		await env.DB.prepare(
			`UPDATE email_verification_tokens
			SET used_at = ?
			WHERE user_id = ?
				AND used_at IS NULL`,
		)
			.bind(consumedAt!.now, userRow!.id)
			.run();

		const raw = "a".repeat(64);
		await env.DB.prepare(
			`INSERT INTO email_verification_tokens (id, user_id, token_hash, created_at, expires_at)
			VALUES (?, ?, ?, ?, ?)`,
		)
			.bind(
				crypto.randomUUID(),
				userRow!.id,
				await sha256Hex(raw),
				"2020-01-01T00:00:00.000Z",
				"2020-01-02T00:00:00.000Z",
			)
			.run();

		const expired = await app.request(
			"/api/auth/verify-email",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ token: raw }),
			},
			env,
		);
		expect(expired.status).toBe(400);
	});

	it("logs in with cookies, serves /me, and rejects bad passwords", async () => {
		await registerResident(app, { email: "login@example.com" });

		const bad = await app.request(
			"/api/auth/login",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({
					email: "login@example.com",
					password: "WrongPass1",
				}),
			},
			env,
		);
		expect(bad.status).toBe(401);

		const login = await app.request(
			"/api/auth/login",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({
					email: "login@example.com",
					password: "Password1",
				}),
			},
			env,
		);
		expect(login.status).toBe(200);
		const jar = sessionJarFromResponse(login);
		expect(jar.cookieHeader.includes("sn_session=")).toBe(true);
		expect(jar.csrfToken).toBeTruthy();

		const meUnauthorized = await app.request("/api/auth/me", {}, env);
		expect(meUnauthorized.status).toBe(401);

		const me = await app.request(
			"/api/auth/me",
			{
				headers: {
					Cookie: jar.cookieHeader,
				},
			},
			env,
		);
		expect(me.status).toBe(200);
		const meBody = (await me.json()) as { email: string; emailVerified: boolean };
		expect(meBody.email).toBe("login@example.com");
		expect(meBody.emailVerified).toBe(false);
	});

	it("logs out and revokes the session", async () => {
		await registerResident(app, { email: "logout@example.com" });
		const login = await app.request(
			"/api/auth/login",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ email: "logout@example.com", password: "Password1" }),
			},
			env,
		);
		const jar = sessionJarFromResponse(login);

		const logout = await app.request(
			"/api/auth/logout",
			{
				method: "POST",
				headers: {
					...jsonHeaders({
						[CSRF_HEADER_NAME]: jar.csrfToken!,
						Cookie: jar.cookieHeader,
					}),
				},
			},
			env,
		);
		expect(logout.status).toBe(200);

		const me = await app.request(
			"/api/auth/me",
			{ headers: { Cookie: jar.cookieHeader } },
			env,
		);
		expect(me.status).toBe(401);
	});

	it("rejects expired sessions", async () => {
		await registerResident(app, { email: "expired@example.com" });
		const user = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
			.bind("expired@example.com")
			.first<{ id: string }>();
		const raw = "b".repeat(64);
		await env.DB.prepare(
			`INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at)
			VALUES (?, ?, ?, ?, ?)`,
		)
			.bind(
				crypto.randomUUID(),
				user!.id,
				await sha256Hex(raw),
				"2020-01-01T00:00:00.000Z",
				"2020-01-02T00:00:00.000Z",
			)
			.run();

		const me = await app.request(
			"/api/auth/me",
			{ headers: { Cookie: `sn_session=${raw}` } },
			env,
		);
		expect(me.status).toBe(401);
	});

	it("changes password and keeps the current session while revoking others", async () => {
		await registerResident(app, { email: "change@example.com" });
		const loginA = await app.request(
			"/api/auth/login",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ email: "change@example.com", password: "Password1" }),
			},
			env,
		);
		const jarA = sessionJarFromResponse(loginA);
		const loginB = await app.request(
			"/api/auth/login",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ email: "change@example.com", password: "Password1" }),
			},
			env,
		);
		const jarB = sessionJarFromResponse(loginB);

		const change = await app.request(
			"/api/auth/change-password",
			{
				method: "POST",
				headers: {
					...jsonHeaders({
						Cookie: jarA.cookieHeader,
						[CSRF_HEADER_NAME]: jarA.csrfToken!,
					}),
				},
				body: JSON.stringify({
					currentPassword: "Password1",
					newPassword: "Password2",
					confirmPassword: "Password2",
				}),
			},
			env,
		);
		expect(change.status).toBe(200);

		const meA = await app.request(
			"/api/auth/me",
			{ headers: { Cookie: jarA.cookieHeader } },
			env,
		);
		expect(meA.status).toBe(200);

		const meB = await app.request(
			"/api/auth/me",
			{ headers: { Cookie: jarB.cookieHeader } },
			env,
		);
		expect(meB.status).toBe(401);
	});

	it("protects forgot-password from account enumeration and resets with single-use tokens", async () => {
		await registerResident(app, { email: "reset@example.com" });

		const unknown = await app.request(
			"/api/auth/forgot-password",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ email: "missing@example.com" }),
			},
			env,
		);
		const known = await app.request(
			"/api/auth/forgot-password",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ email: "reset@example.com" }),
			},
			env,
		);
		expect(unknown.status).toBe(200);
		expect(known.status).toBe(200);
		expect(await unknown.json()).toEqual(await known.json());

		const mail = findLatestLocalEmail("reset@example.com", "password_reset");
		expect(mail).toBeTruthy();

		const login = await app.request(
			"/api/auth/login",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ email: "reset@example.com", password: "Password1" }),
			},
			env,
		);
		const jar = sessionJarFromResponse(login);

		const reset = await app.request(
			"/api/auth/reset-password",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({
					token: mail!.token,
					newPassword: "Password9",
					confirmPassword: "Password9",
				}),
			},
			env,
		);
		expect(reset.status).toBe(200);

		const me = await app.request(
			"/api/auth/me",
			{ headers: { Cookie: jar.cookieHeader } },
			env,
		);
		expect(me.status).toBe(401);

		const reuse = await app.request(
			"/api/auth/reset-password",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({
					token: mail!.token,
					newPassword: "Password8",
					confirmPassword: "Password8",
				}),
			},
			env,
		);
		expect(reuse.status).toBe(400);

		const expiredRaw = "c".repeat(64);
		const user = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
			.bind("reset@example.com")
			.first<{ id: string }>();
		await env.DB.prepare(
			`INSERT INTO password_reset_tokens (id, user_id, token_hash, created_at, expires_at)
			VALUES (?, ?, ?, ?, ?)`,
		)
			.bind(
				crypto.randomUUID(),
				user!.id,
				await sha256Hex(expiredRaw),
				"2020-01-01T00:00:00.000Z",
				"2020-01-02T00:00:00.000Z",
			)
			.run();
		const expired = await app.request(
			"/api/auth/reset-password",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({
					token: expiredRaw,
					newPassword: "Password7",
					confirmPassword: "Password7",
				}),
			},
			env,
		);
		expect(expired.status).toBe(400);
	});

	it("rejects missing CSRF and invalid origins on cookie-authenticated requests", async () => {
		await registerResident(app, { email: "csrf@example.com" });
		const login = await app.request(
			"/api/auth/login",
			{
				method: "POST",
				headers: jsonHeaders(),
				body: JSON.stringify({ email: "csrf@example.com", password: "Password1" }),
			},
			env,
		);
		const jar = sessionJarFromResponse(login);

		const csrfMissing = await app.request(
			"/api/auth/logout",
			{
				method: "POST",
				headers: {
					Origin: TEST_ORIGIN,
					Cookie: jar.cookieHeader,
				},
			},
			env,
		);
		expect(csrfMissing.status).toBe(403);

		const badOrigin = await app.request(
			"/api/auth/login",
			{
				method: "POST",
				headers: {
					Origin: "https://evil.example",
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ email: "csrf@example.com", password: "Password1" }),
			},
			env,
		);
		expect(badOrigin.status).toBe(403);
	});

	it("rate limits repeated login attempts", async () => {
		await registerResident(app, { email: "limit@example.com" });

		let lastStatus = 0;
		for (let i = 0; i < 11; i += 1) {
			const response = await app.request(
				"/api/auth/login",
				{
					method: "POST",
					headers: jsonHeaders(),
					body: JSON.stringify({
						email: "limit@example.com",
						password: "WrongPass1",
					}),
				},
				env,
			);
			lastStatus = response.status;
		}
		expect(lastStatus).toBe(429);
	});

	it("documents auth paths in OpenAPI", async () => {
		const response = await app.request("/api/openapi.json", {}, env);
		const document = (await response.json()) as { paths?: Record<string, unknown> };
		expect(document.paths?.["/api/auth/register"]).toBeTruthy();
		expect(document.paths?.["/api/auth/login"]).toBeTruthy();
		expect(document.paths?.["/api/auth/me"]).toBeTruthy();
		expect(document.paths?.["/api/auth/reset-password"]).toBeTruthy();
	});
});
