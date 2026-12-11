import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../worker/app.ts";
import { CSRF_HEADER_NAME } from "../worker/config/auth.ts";
import { clearLocalEmailOutbox } from "../worker/services/email-service.ts";
import { clearMemoryRateLimits } from "../worker/services/rate-limit-service.ts";
import {
	jsonHeaders,
	registerResident,
	sessionJarFromResponse,
	TEST_ORIGIN,
} from "./auth-helpers.ts";

const PASSWORD = "Password1";
const PLATFORM_SECRET = "test-platform-secret-value";

type Jar = { cookieHeader: string; csrfToken: string | undefined };

async function request(
	method: string,
	path: string,
	options: { jar?: Jar; body?: unknown; headers?: Record<string, string>; env?: typeof env } = {},
): Promise<Response> {
	const headers: Record<string, string> = {
		...(jsonHeaders() as Record<string, string>),
		...options.headers,
	};
	if (options.jar) {
		headers.Cookie = options.jar.cookieHeader;
		if (options.jar.csrfToken) {
			headers[CSRF_HEADER_NAME] = options.jar.csrfToken;
		}
	}
	return app.request(
		path,
		{
			method,
			headers,
			body: options.body === undefined ? undefined : JSON.stringify(options.body),
		},
		options.env ?? env,
	);
}

async function login(email: string): Promise<Jar> {
	const response = await request("POST", "/api/auth/login", { body: { email, password: PASSWORD } });
	expect(response.status).toBe(200);
	return sessionJarFromResponse(response);
}

async function signup(
	slug: string,
	email = `${slug}@owner.test`,
): Promise<{ organizationId: string; jar: Jar }> {
	const response = await request("POST", "/api/signup/organization", {
		body: {
			organizationName: `${slug} hostels`,
			organizationSlug: slug,
			fullName: "Hostel Owner",
			email,
			password: PASSWORD,
			confirmPassword: PASSWORD,
		},
	});
	expect(response.status).toBe(201);
	const jar = sessionJarFromResponse(response);
	const body = (await response.json()) as { organization: { id: string } };
	return { organizationId: body.organization.id, jar };
}

async function makeProperty(organizationId: string, jar: Jar, code = "main") {
	return request("POST", `/api/organizations/${organizationId}/properties`, {
		jar,
		body: { name: `PG ${code}`, code, accommodationGender: "women", countryCode: "in" },
	});
}

async function makePricedBed(organizationId: string, jar: Jar) {
	const property = (await (await makeProperty(organizationId, jar)).json()) as { id: string };
	const room = await request(
		"POST",
		`/api/organizations/${organizationId}/properties/${property.id}/rooms`,
		{
			jar,
			body: { name: "Room 1", code: "101", monthlyRentMinor: 500000, securityDepositMinor: 1000000 },
		},
	);
	expect(room.status).toBe(201);
	const roomBody = (await room.json()) as { id: string; monthlyRentMinor: number };
	expect(roomBody.monthlyRentMinor).toBe(500000);
	const bed = await request(
		"POST",
		`/api/organizations/${organizationId}/rooms/${roomBody.id}/beds`,
		{ jar, body: { label: "a" } },
	);
	expect(bed.status).toBe(201);
	const bedBody = (await bed.json()) as { id: string };
	return { propertyId: property.id, bedId: bedBody.id };
}

async function applyAndVerify(organizationId: string, email: string) {
	const response = await registerResident(app, { email, organizationId, requestedPropertyId: null });
	expect(response.status).toBe(201);
	const user = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
		.bind(email)
		.first<{ id: string }>();
	await env.DB.prepare("UPDATE users SET email_verified_at = ? WHERE id = ?")
		.bind("2026-01-01T00:00:00.000Z", user!.id)
		.run();
	const application = await env.DB.prepare("SELECT id FROM resident_applications WHERE user_id = ?")
		.bind(user!.id)
		.first<{ id: string }>();
	return { userId: user!.id, applicationId: application!.id };
}

type Payment = { id: string; kind: string; status: string; amountMinor: number };

describe("multi-hostel SaaS, payments and realtime", { concurrent: false }, () => {
	beforeEach(async () => {
		await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
		clearLocalEmailOutbox();
		clearMemoryRateLimits();
	});

	afterEach(async () => {
		await reset();
		clearLocalEmailOutbox();
		clearMemoryRateLimits();
	});

	describe("subscriptions", () => {
		it("lists public plans without the internal trial plan", async () => {
			const response = await request("GET", "/api/plans");
			expect(response.status).toBe(200);
			const body = (await response.json()) as { items: { id: string }[] };
			expect(body.items.map((plan) => plan.id)).toEqual(["starter", "growth", "scale"]);
		});

		it("lets an owner start a trial, signs them in, and enforces the trial limit", async () => {
			const { organizationId, jar } = await signup("sunrise");

			const subscription = await request("GET", `/api/organizations/${organizationId}/subscription`, {
				jar,
			});
			expect(subscription.status).toBe(200);
			const state = (await subscription.json()) as {
				status: string;
				entitled: boolean;
				limits: { maxProperties: number };
			};
			expect(state.status).toBe("trialing");
			expect(state.entitled).toBe(true);
			expect(state.limits.maxProperties).toBe(1);

			expect((await makeProperty(organizationId, jar, "one")).status).toBe(201);
			const second = await makeProperty(organizationId, jar, "two");
			expect(second.status).toBe(402);
		});

		it("rejects duplicate organization slugs and emails", async () => {
			await signup("sunrise");
			const sameSlug = await request("POST", "/api/signup/organization", {
				body: {
					organizationName: "Other",
					organizationSlug: "sunrise",
					fullName: "Someone",
					email: "someone@owner.test",
					password: PASSWORD,
					confirmPassword: PASSWORD,
				},
			});
			expect(sameSlug.status).toBe(409);
		});

		it("lets only the platform operator change a plan", async () => {
			const { organizationId, jar } = await signup("sunrise");
			const path = `/api/platform/organizations/${organizationId}/subscription`;
			const body = { planId: "growth", status: "active", periodDays: 30 };

			const notConfigured = await request("PUT", path, {
				body,
				headers: { "X-Platform-Secret": PLATFORM_SECRET },
			});
			expect(notConfigured.status).toBe(404);

			const configuredEnv = { ...env, PLATFORM_ADMIN_SECRET: PLATFORM_SECRET };
			const wrong = await request("PUT", path, {
				body,
				headers: { "X-Platform-Secret": "nope" },
				env: configuredEnv,
			});
			expect(wrong.status).toBe(403);

			// A signed-in owner cannot upgrade themselves without the secret.
			const asOwner = await request("PUT", path, { jar, body, env: configuredEnv });
			expect(asOwner.status).toBe(403);

			const ok = await request("PUT", path, {
				body,
				headers: { "X-Platform-Secret": PLATFORM_SECRET },
				env: configuredEnv,
			});
			expect(ok.status).toBe(200);
			expect(((await ok.json()) as { status: string; planName: string }).status).toBe("active");

			expect((await makeProperty(organizationId, jar, "one")).status).toBe(201);
			expect((await makeProperty(organizationId, jar, "two")).status).toBe(201);
		});

		it("blocks adding properties after the trial ends", async () => {
			const { organizationId, jar } = await signup("sunrise");
			await env.DB.prepare(
				"UPDATE organization_subscriptions SET trial_ends_at = ? WHERE organization_id = ?",
			)
				.bind("2020-01-01T00:00:00.000Z", organizationId)
				.run();
			const response = await makeProperty(organizationId, jar);
			expect(response.status).toBe(402);
			const state = await request("GET", `/api/organizations/${organizationId}/subscription`, { jar });
			expect(((await state.json()) as { status: string }).status).toBe("expired");
		});
	});

	describe("two hostel businesses stay isolated", () => {
		it("does not let one owner read another organization's payments", async () => {
			const first = await signup("alpha");
			const second = await signup("beta");
			const response = await request("GET", `/api/organizations/${second.organizationId}/payments`, {
				jar: first.jar,
			});
			expect(response.status).toBe(403);
		});

		it("lets a signed-in resident apply to another hostel business without a new account", async () => {
			const first = await signup("alpha");
			const second = await signup("beta");
			const { userId } = await applyAndVerify(first.organizationId, "guest@resident.test");
			const guest = await login("guest@resident.test");

			const apply = await request(
				"POST",
				`/api/organizations/${second.organizationId}/resident-applications`,
				{ jar: guest, body: { phone: "9999999999", preferredSharing: 2 } },
			);
			expect(apply.status).toBe(201);
			const duplicate = await request(
				"POST",
				`/api/organizations/${second.organizationId}/resident-applications`,
				{ jar: guest, body: {} },
			);
			expect(duplicate.status).toBe(409);

			const mine = await request("GET", "/api/me/applications", { jar: guest });
			const list = (await mine.json()) as { items: { organizationName: string; status: string }[] };
			expect(list.items.map((item) => item.organizationName).sort()).toEqual([
				"alpha hostels",
				"beta hostels",
			]);

			const application = (
				list as unknown as { items: { id: string; organizationName: string }[] }
			).items.find((item) => item.organizationName === "beta hostels")!;
			const withdraw = await request(
				"POST",
				`/api/organizations/${second.organizationId}/resident-applications/${application.id}/withdraw`,
				{ jar: guest },
			);
			expect(withdraw.status).toBe(200);
			expect(userId).toBeTruthy();
		});
	});

	describe("approval with a bed, and payments", () => {
		async function approvedResident() {
			const { organizationId, jar } = await signup("sunrise");
			const { propertyId, bedId } = await makePricedBed(organizationId, jar);
			const { applicationId } = await applyAndVerify(organizationId, "ravi@resident.test");

			const approve = await request(
				"POST",
				`/api/organizations/${organizationId}/resident-applications/${applicationId}/approve`,
				{ jar, body: { bedId, startDate: "2030-01-05" } },
			);
			expect(approve.status).toBe(200);
			const result = (await approve.json()) as {
				stay: { id: string; status: string } | null;
				charges: Payment[];
				reservationWarning: string | null;
			};
			return { organizationId, jar, propertyId, bedId, result };
		}

		it("reserves the bed and creates the deposit and first rent", async () => {
			const { bedId, result } = await approvedResident();
			expect(result.reservationWarning).toBeNull();
			expect(result.stay?.status).toBe("planned");
			expect(result.charges.map((charge) => charge.kind).sort()).toEqual(["rent", "security_deposit"]);
			const bed = await env.DB.prepare("SELECT status FROM beds WHERE id = ?")
				.bind(bedId)
				.first<{ status: string }>();
			expect(bed?.status).toBe("reserved");
		});

		it("releases the reserved bed when the planned stay is cancelled", async () => {
			const { organizationId, jar, bedId, result } = await approvedResident();
			const cancel = await request(
				"POST",
				`/api/organizations/${organizationId}/stays/${result.stay!.id}/cancel`,
				{ jar },
			);
			expect(cancel.status).toBe(200);
			const bed = await env.DB.prepare("SELECT status FROM beds WHERE id = ?")
				.bind(bedId)
				.first<{ status: string }>();
			expect(bed?.status).toBe("available");
		});

		it("approves without a bed when none is chosen", async () => {
			const { organizationId, jar } = await signup("sunrise");
			const { applicationId } = await applyAndVerify(organizationId, "ravi@resident.test");
			const approve = await request(
				"POST",
				`/api/organizations/${organizationId}/resident-applications/${applicationId}/approve`,
				{ jar },
			);
			expect(approve.status).toBe(200);
			const body = (await approve.json()) as { stay: unknown; charges: unknown[] };
			expect(body.stay).toBeNull();
			expect(body.charges).toEqual([]);
		});

		it("walks a UPI payment through resident submit, staff reject, resubmit and confirm", async () => {
			const { organizationId, jar, result } = await approvedResident();
			const resident = await login("ravi@resident.test");
			const rent = result.charges.find((charge) => charge.kind === "rent")!;
			const base = `/api/organizations/${organizationId}/payments`;

			const mine = await request("GET", `${base}/mine`, { jar: resident });
			expect(((await mine.json()) as { items: Payment[] }).items).toHaveLength(2);

			const cash = await request("POST", `${base}/${rent.id}/submit`, {
				jar: resident,
				body: { method: "cash", reference: "x" },
			});
			expect(cash.status).toBe(400);

			const submit = await request("POST", `${base}/${rent.id}/submit`, {
				jar: resident,
				body: { method: "upi", reference: "UPI123456" },
			});
			expect(submit.status).toBe(200);
			expect(((await submit.json()) as Payment).status).toBe("submitted");

			// A resident cannot confirm their own payment.
			const selfConfirm = await request("POST", `${base}/${rent.id}/record`, {
				jar: resident,
				body: { method: "upi" },
			});
			expect(selfConfirm.status).toBe(403);

			const reject = await request("POST", `${base}/${rent.id}/reject`, {
				jar,
				body: { note: "Amount did not arrive" },
			});
			expect(reject.status).toBe(200);
			expect(((await reject.json()) as Payment).status).toBe("pending");

			await request("POST", `${base}/${rent.id}/submit`, {
				jar: resident,
				body: { method: "upi", reference: "UPI777777" },
			});
			const confirm = await request("POST", `${base}/${rent.id}/record`, {
				jar,
				body: { method: "upi" },
			});
			expect(confirm.status).toBe(200);
			expect(((await confirm.json()) as Payment).status).toBe("paid");

			const again = await request("POST", `${base}/${rent.id}/record`, {
				jar,
				body: { method: "cash" },
			});
			expect(again.status).toBe(409);

			const summary = await request("GET", `${base}/summary`, { jar });
			const totals = (await summary.json()) as { pendingCount: number; collectedThisMonthMinor: number };
			expect(totals.pendingCount).toBe(1);
			expect(totals.collectedThisMonthMinor).toBe(500000);
		});

		it("records cash, voids a charge, and keeps the audit row", async () => {
			const { organizationId, jar, result } = await approvedResident();
			const base = `/api/organizations/${organizationId}/payments`;
			const deposit = result.charges.find((charge) => charge.kind === "security_deposit")!;

			const cash = await request("POST", `${base}/${deposit.id}/record`, {
				jar,
				body: { method: "cash", reference: "Receipt 12" },
			});
			expect(cash.status).toBe(200);
			expect(((await cash.json()) as Payment).status).toBe("paid");

			const rent = result.charges.find((charge) => charge.kind === "rent")!;
			const noReason = await request("POST", `${base}/${rent.id}/void`, { jar, body: {} });
			expect(noReason.status).toBe(400);
			const voided = await request("POST", `${base}/${rent.id}/void`, {
				jar,
				body: { reason: "Entered by mistake" },
			});
			expect(voided.status).toBe(200);
			const row = await env.DB.prepare("SELECT status FROM payments WHERE id = ?")
				.bind(rent.id)
				.first<{ status: string }>();
			expect(row?.status).toBe("void");
		});

		it("generates monthly rent once per resident per month", async () => {
			const { organizationId, jar, result } = await approvedResident();
			const activate = await request(
				"POST",
				`/api/organizations/${organizationId}/stays/${result.stay!.id}/activate`,
				{ jar },
			);
			expect(activate.status).toBe(200);

			const first = await request("POST", `/api/organizations/${organizationId}/payments/generate-rent`, {
				jar,
				body: { period: "2030-02" },
			});
			expect(first.status).toBe(200);
			expect(((await first.json()) as { created: number }).created).toBe(1);

			const second = await request("POST", `/api/organizations/${organizationId}/payments/generate-rent`, {
				jar,
				body: { period: "2030-02" },
			});
			const repeat = (await second.json()) as { created: number; skipped: number };
			expect(repeat.created).toBe(0);
			expect(repeat.skipped).toBe(1);
		});
	});

	describe("realtime", () => {
		const upgradeHeaders = (origin: string | undefined) => {
			const headers: Record<string, string> = { Upgrade: "websocket" };
			if (origin) {
				headers.Origin = origin;
			}
			return headers;
		};

		async function connect(path: string, jar: Jar | undefined, origin = TEST_ORIGIN) {
			const headers: Record<string, string> = { ...upgradeHeaders(origin) };
			if (jar) {
				headers.Cookie = jar.cookieHeader;
			}
			return app.request(path, { method: "GET", headers }, env);
		}

		it("rejects unauthenticated, cross-origin, and non-staff connections", async () => {
			const { organizationId, jar } = await signup("sunrise");
			const path = `/api/organizations/${organizationId}/realtime`;

			expect((await connect(path, undefined)).status).toBe(401);
			expect((await connect(path, jar, "https://evil.example")).status).toBe(403);

			const noUpgrade = await app.request(path, { headers: { Cookie: jar.cookieHeader } }, env);
			expect(noUpgrade.status).toBe(400);

			await applyAndVerify(organizationId, "ravi@resident.test");
			const { applicationId } = (await env.DB.prepare(
				"SELECT id AS applicationId FROM resident_applications LIMIT 1",
			).first()) as { applicationId: string };
			await request(
				"POST",
				`/api/organizations/${organizationId}/resident-applications/${applicationId}/approve`,
				{ jar },
			);
			const resident = await login("ravi@resident.test");
			expect((await connect(path, resident)).status).toBe(403);
			expect((await connect("/api/realtime/me", undefined)).status).toBe(401);
		});

		it("pushes live events to the right sockets", async () => {
			const { organizationId, jar } = await signup("sunrise");
			const staffSocketResponse = await connect(`/api/organizations/${organizationId}/realtime`, jar);
			expect(staffSocketResponse.status).toBe(101);
			const staffSocket = staffSocketResponse.webSocket!;
			staffSocket.accept();
			const messages: { type: string }[] = [];
			staffSocket.addEventListener("message", (event) => {
				messages.push(JSON.parse(event.data as string) as { type: string });
			});

			// A new applicant registering is announced to staff.
			await registerResident(app, {
				email: "new@resident.test",
				organizationId,
				requestedPropertyId: null,
			});

			for (let attempt = 0; attempt < 50 && !messages.some((m) => m.type === "application.submitted"); attempt++) {
				await new Promise((resolve) => setTimeout(resolve, 20));
			}
			expect(messages.map((m) => m.type)).toContain("realtime.connected");
			expect(messages.map((m) => m.type)).toContain("application.submitted");
			staffSocket.close();
		});
	});
});
