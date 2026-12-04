import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../worker/app.ts";
import { CSRF_HEADER_NAME } from "../worker/config/auth.ts";
import { clearLocalEmailOutbox } from "../worker/services/email-service.ts";
import { hashPassword } from "../worker/services/password-service.ts";
import { clearMemoryRateLimits } from "../worker/services/rate-limit-service.ts";
import { jsonHeaders, registerResident, sessionJarFromResponse } from "./auth-helpers.ts";

const BOOTSTRAP_SECRET = "test-bootstrap-secret-value";
const OWNER_EMAIL = "owner@staynest.test";
const PASSWORD = "Password1";

type Jar = { cookieHeader: string; csrfToken: string | undefined };

async function request(
	method: string,
	path: string,
	options: { jar?: Jar; body?: unknown } = {},
): Promise<Response> {
	const headers: Record<string, string> = { ...(jsonHeaders() as Record<string, string>) };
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
		env,
	);
}

async function login(email: string): Promise<Jar> {
	const response = await request("POST", "/api/auth/login", {
		body: { email, password: PASSWORD },
	});
	expect(response.status).toBe(200);
	return sessionJarFromResponse(response);
}

async function bootstrapOwner(): Promise<{ organizationId: string; ownerJar: Jar }> {
	const response = await request("POST", "/api/bootstrap/first-owner", {
		body: {
			secret: BOOTSTRAP_SECRET,
			organizationName: "StayNest PG",
			organizationSlug: "staynest-pg",
			fullName: "Asha Owner",
			email: OWNER_EMAIL,
			password: PASSWORD,
			confirmPassword: PASSWORD,
		},
	});
	expect(response.status).toBe(201);
	const body = (await response.json()) as { organization: { id: string } };
	return { organizationId: body.organization.id, ownerJar: await login(OWNER_EMAIL) };
}

async function insertMember(
	organizationId: string,
	email: string,
	role: "admin" | "staff" | "owner",
): Promise<void> {
	const userId = crypto.randomUUID();
	const password = await hashPassword(PASSWORD);
	await env.DB.batch([
		env.DB.prepare(
			"INSERT INTO users (id, email, full_name, email_verified_at) VALUES (?, ?, ?, ?)",
		).bind(userId, email, `${role} user`, "2026-01-01T00:00:00.000Z"),
		env.DB.prepare(
			"INSERT INTO user_credentials (user_id, password_hash, password_algorithm) VALUES (?, ?, ?)",
		).bind(userId, password.passwordHash, password.passwordAlgorithm),
		env.DB.prepare(
			"INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES (?, ?, ?, ?)",
		).bind(crypto.randomUUID(), organizationId, userId, role),
	]);
}

type Inventory = { propertyId: string; roomId: string; bedId: string; secondBedId: string };

async function createInventory(organizationId: string, jar: Jar): Promise<Inventory> {
	const property = await request("POST", `/api/organizations/${organizationId}/properties`, {
		jar,
		body: { name: "Main PG", code: "Main", accommodationGender: "women", countryCode: "in" },
	});
	expect(property.status).toBe(201);
	const propertyBody = (await property.json()) as { id: string; code: string; foodIncluded: boolean };
	expect(propertyBody.code).toBe("main");
	expect(propertyBody.foodIncluded).toBe(true);

	const room = await request(
		"POST",
		`/api/organizations/${organizationId}/properties/${propertyBody.id}/rooms`,
		{ jar, body: { name: "Room 101", code: "101" } },
	);
	expect(room.status).toBe(201);
	const roomBody = (await room.json()) as { id: string; accommodationGender: string };
	expect(roomBody.accommodationGender).toBe("women");

	const beds: string[] = [];
	for (const label of ["a", "b"]) {
		const bed = await request(
			"POST",
			`/api/organizations/${organizationId}/rooms/${roomBody.id}/beds`,
			{ jar, body: { label } },
		);
		expect(bed.status).toBe(201);
		beds.push(((await bed.json()) as { id: string }).id);
	}

	return {
		propertyId: propertyBody.id,
		roomId: roomBody.id,
		bedId: beds[0],
		secondBedId: beds[1],
	};
}

async function registerAndVerify(
	organizationId: string,
	email: string,
	verify = true,
): Promise<string> {
	const response = await registerResident(app, { email, organizationId, requestedPropertyId: null });
	expect(response.status).toBe(201);
	const user = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
		.bind(email)
		.first<{ id: string }>();
	if (verify) {
		await env.DB.prepare("UPDATE users SET email_verified_at = ? WHERE id = ?")
			.bind("2026-01-01T00:00:00.000Z", user!.id)
			.run();
	}
	const application = await env.DB.prepare(
		"SELECT id FROM resident_applications WHERE user_id = ?",
	)
		.bind(user!.id)
		.first<{ id: string }>();
	return application!.id;
}

async function bedStatus(bedId: string): Promise<string | undefined> {
	const row = await env.DB.prepare("SELECT status FROM beds WHERE id = ?")
		.bind(bedId)
		.first<{ status: string }>();
	return row?.status;
}

describe("domain API", { concurrent: false }, () => {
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

	it("documents the domain routes in the OpenAPI document", async () => {
		const response = await request("GET", "/api/openapi.json");
		expect(response.status).toBe(200);
		const doc = (await response.json()) as { paths: Record<string, unknown> };
		for (const path of [
			"/api/bootstrap/first-owner",
			"/api/organizations/public",
			"/api/organizations/{organizationId}/properties/{propertyId}/rooms",
			"/api/organizations/{organizationId}/rooms/{roomId}/beds",
			"/api/organizations/{organizationId}/resident-applications/{applicationId}/approve",
			"/api/organizations/{organizationId}/stays/{stayId}/complete",
			"/api/organizations/{organizationId}/dashboard/admin",
		]) {
			expect(doc.paths[path], path).toBeDefined();
		}
	});

	describe("bootstrap", () => {
		it("creates the first owner once and only with the right secret", async () => {
			const body = {
				organizationName: "StayNest PG",
				organizationSlug: "staynest-pg",
				fullName: "Asha Owner",
				email: OWNER_EMAIL,
				password: PASSWORD,
				confirmPassword: PASSWORD,
			};

			const wrong = await request("POST", "/api/bootstrap/first-owner", {
				body: { ...body, secret: "not-the-secret" },
			});
			expect(wrong.status).toBe(403);

			const notConfigured = await app.request(
				"/api/bootstrap/first-owner",
				{
					method: "POST",
					headers: jsonHeaders(),
					body: JSON.stringify({ ...body, secret: BOOTSTRAP_SECRET }),
				},
				{ ...env, BOOTSTRAP_SECRET: undefined },
			);
			expect(notConfigured.status).toBe(404);

			const ok = await request("POST", "/api/bootstrap/first-owner", {
				body: { ...body, secret: BOOTSTRAP_SECRET },
			});
			expect(ok.status).toBe(201);

			const owner = await env.DB.prepare(
				`SELECT u.email_verified_at, m.role
				FROM users u
				INNER JOIN organization_memberships m ON m.user_id = u.id
				WHERE u.email = ?`,
			)
				.bind(OWNER_EMAIL)
				.first<{ email_verified_at: string | null; role: string }>();
			expect(owner?.role).toBe("owner");
			expect(owner?.email_verified_at).not.toBeNull();

			const again = await request("POST", "/api/bootstrap/first-owner", {
				body: { ...body, secret: BOOTSTRAP_SECRET, email: "other@staynest.test" },
			});
			expect(again.status).toBe(409);

			await login(OWNER_EMAIL);
		});
	});

	describe("public organizations", () => {
		it("lists active organizations with active properties without authentication", async () => {
			const { organizationId, ownerJar } = await bootstrapOwner();
			await createInventory(organizationId, ownerJar);

			const response = await request("GET", "/api/organizations/public");
			expect(response.status).toBe(200);
			const body = (await response.json()) as {
				total: number;
				items: { id: string; properties: { code: string; foodIncluded: boolean }[] }[];
			};
			expect(body.total).toBe(1);
			expect(body.items[0].id).toBe(organizationId);
			expect(body.items[0].properties).toEqual([
				expect.objectContaining({ code: "main", foodIncluded: true }),
			]);
		});
	});

	describe("authorization", () => {
		it("requires authentication and a membership in the path organization", async () => {
			const { organizationId, ownerJar } = await bootstrapOwner();

			const anonymous = await request("GET", `/api/organizations/${organizationId}`);
			expect(anonymous.status).toBe(401);

			const own = await request("GET", `/api/organizations/${organizationId}`, { jar: ownerJar });
			expect(own.status).toBe(200);

			// A second tenant's owner cannot read or write the first tenant.
			const otherOrgId = crypto.randomUUID();
			await env.DB.prepare("INSERT INTO organizations (id, name, slug) VALUES (?, ?, ?)")
				.bind(otherOrgId, "Other PG", "other-pg")
				.run();
			await insertMember(otherOrgId, "other-owner@staynest.test", "owner");
			const otherJar = await login("other-owner@staynest.test");

			const crossRead = await request("GET", `/api/organizations/${organizationId}/properties`, {
				jar: otherJar,
			});
			expect(crossRead.status).toBe(403);
			const crossWrite = await request("PATCH", `/api/organizations/${organizationId}`, {
				jar: otherJar,
				body: { name: "Hijacked" },
			});
			expect(crossWrite.status).toBe(403);
		});

		it("lets owners patch the organization but not staff", async () => {
			const { organizationId, ownerJar } = await bootstrapOwner();
			await insertMember(organizationId, "staff@staynest.test", "staff");
			const staffJar = await login("staff@staynest.test");

			const forbidden = await request("PATCH", `/api/organizations/${organizationId}`, {
				jar: staffJar,
				body: { city: "Pune" },
			});
			expect(forbidden.status).toBe(403);

			const updated = await request("PATCH", `/api/organizations/${organizationId}`, {
				jar: ownerJar,
				body: { city: "Pune", contactEmail: "Hello@StayNest.test", description: "  " },
			});
			expect(updated.status).toBe(200);
			expect(await updated.json()).toEqual(
				expect.objectContaining({ city: "Pune", contactEmail: "hello@staynest.test", description: null }),
			);
		});
	});

	describe("inventory", () => {
		it("stores food_included as 0/1, allows staff management, and blocks residents", async () => {
			const { organizationId, ownerJar } = await bootstrapOwner();
			await insertMember(organizationId, "staff@staynest.test", "staff");
			const staffJar = await login("staff@staynest.test");
			const inventory = await createInventory(organizationId, ownerJar);

			const stored = await env.DB.prepare("SELECT food_included FROM properties WHERE id = ?")
				.bind(inventory.propertyId)
				.first<{ food_included: number }>();
			expect(stored?.food_included).toBe(1);

			const patch = await request(
				"PATCH",
				`/api/organizations/${organizationId}/properties/${inventory.propertyId}`,
				{ jar: staffJar, body: { foodIncluded: false, contactPhone: "+91 99999 00000" } },
			);
			expect(patch.status).toBe(200);
			expect(await patch.json()).toEqual(
				expect.objectContaining({ foodIncluded: false, contactPhone: "+91 99999 00000" }),
			);
			const after = await env.DB.prepare("SELECT food_included FROM properties WHERE id = ?")
				.bind(inventory.propertyId)
				.first<{ food_included: number }>();
			expect(after?.food_included).toBe(0);

			const wrongGender = await request(
				"POST",
				`/api/organizations/${organizationId}/properties/${inventory.propertyId}/rooms`,
				{ jar: staffJar, body: { name: "Room 102", code: "102", accommodationGender: "men" } },
			);
			expect(wrongGender.status).toBe(400);

			const duplicateRoom = await request(
				"POST",
				`/api/organizations/${organizationId}/properties/${inventory.propertyId}/rooms`,
				{ jar: staffJar, body: { name: "Dup", code: "101" } },
			);
			expect(duplicateRoom.status).toBe(409);

			const applicationId = await registerAndVerify(organizationId, "resident@staynest.test");
			const approve = await request(
				"POST",
				`/api/organizations/${organizationId}/resident-applications/${applicationId}/approve`,
				{ jar: ownerJar },
			);
			expect(approve.status).toBe(200);
			const residentJar = await login("resident@staynest.test");
			const residentList = await request("GET", `/api/organizations/${organizationId}/properties`, {
				jar: residentJar,
			});
			expect(residentList.status).toBe(403);
		});
	});

	describe("resident applications", () => {
		it("approves atomically with membership and profile, and enforces roles and state", async () => {
			const { organizationId, ownerJar } = await bootstrapOwner();
			await insertMember(organizationId, "staff@staynest.test", "staff");
			const staffJar = await login("staff@staynest.test");
			const base = `/api/organizations/${organizationId}/resident-applications`;

			const unverifiedId = await registerAndVerify(organizationId, "unverified@staynest.test", false);
			const unverified = await request("POST", `${base}/${unverifiedId}/approve`, { jar: ownerJar });
			expect(unverified.status).toBe(400);
			const stillPending = await env.DB.prepare(
				"SELECT status FROM resident_applications WHERE id = ?",
			)
				.bind(unverifiedId)
				.first<{ status: string }>();
			expect(stillPending?.status).toBe("pending");

			const applicationId = await registerAndVerify(organizationId, "ok@staynest.test");

			const staffList = await request("GET", base, { jar: staffJar });
			expect(staffList.status).toBe(200);
			const staffApprove = await request("POST", `${base}/${applicationId}/approve`, { jar: staffJar });
			expect(staffApprove.status).toBe(403);

			const approve = await request("POST", `${base}/${applicationId}/approve`, { jar: ownerJar });
			expect(approve.status).toBe(200);
			const approved = (await approve.json()) as {
				residentProfileId: string;
				application: { status: string };
			};
			expect(approved.application.status).toBe("approved");

			const counts = await env.DB.prepare(
				`SELECT
					(SELECT COUNT(*) FROM organization_memberships WHERE role = 'resident') AS memberships,
					(SELECT COUNT(*) FROM resident_profiles WHERE id = ?) AS profiles`,
			)
				.bind(approved.residentProfileId)
				.first<{ memberships: number; profiles: number }>();
			expect(counts).toEqual({ memberships: 1, profiles: 1 });

			const second = await request("POST", `${base}/${applicationId}/approve`, { jar: ownerJar });
			expect(second.status).toBe(409);
			const reject = await request("POST", `${base}/${applicationId}/reject`, { jar: ownerJar });
			expect(reject.status).toBe(409);

			const rejectId = await registerAndVerify(organizationId, "nope@staynest.test");
			const rejected = await request("POST", `${base}/${rejectId}/reject`, {
				jar: ownerJar,
				body: { reason: "No vacancy" },
			});
			expect(rejected.status).toBe(200);
			expect(await rejected.json()).toEqual(
				expect.objectContaining({
					application: expect.objectContaining({ status: "rejected", rejectionReason: "No vacancy" }),
				}),
			);
		});

		it("lets an unapproved applicant read only their own application status", async () => {
			const { organizationId } = await bootstrapOwner();
			await registerAndVerify(organizationId, "applicant@staynest.test");
			const jar = await login("applicant@staynest.test");

			const mine = await request(
				"GET",
				`/api/organizations/${organizationId}/resident-applications/mine`,
				{ jar },
			);
			expect(mine.status).toBe(200);
			const body = (await mine.json()) as { items: { status: string }[] };
			expect(body.items).toHaveLength(1);
			expect(body.items[0].status).toBe("pending");

			const all = await request(
				"GET",
				`/api/organizations/${organizationId}/resident-applications`,
				{ jar },
			);
			expect(all.status).toBe(403);
		});
	});

	describe("stays", () => {
		it("assigns, completes, and cancels stays while keeping bed status in sync", async () => {
			const { organizationId, ownerJar } = await bootstrapOwner();
			await insertMember(organizationId, "staff@staynest.test", "staff");
			const staffJar = await login("staff@staynest.test");
			const inventory = await createInventory(organizationId, ownerJar);
			const base = `/api/organizations/${organizationId}`;

			const profileIds: string[] = [];
			for (const email of ["r1@staynest.test", "r2@staynest.test"]) {
				const applicationId = await registerAndVerify(organizationId, email);
				const approved = await request(
					"POST",
					`${base}/resident-applications/${applicationId}/approve`,
					{ jar: ownerJar },
				);
				expect(approved.status).toBe(200);
				profileIds.push(((await approved.json()) as { residentProfileId: string }).residentProfileId);
			}

			// Out-of-service bed is rejected.
			const outOfService = await request("PATCH", `${base}/beds/${inventory.secondBedId}`, {
				jar: staffJar,
				body: { status: "out_of_service" },
			});
			expect(outOfService.status).toBe(200);
			const rejected = await request("POST", `${base}/stays`, {
				jar: staffJar,
				body: { residentProfileId: profileIds[0], bedId: inventory.secondBedId, startDate: "2026-12-01" },
			});
			expect(rejected.status).toBe(409);

			// Assign an active stay: bed becomes occupied.
			const created = await request("POST", `${base}/stays`, {
				jar: staffJar,
				body: { residentProfileId: profileIds[0], bedId: inventory.bedId, startDate: "2026-12-01" },
			});
			expect(created.status).toBe(201);
			const stay = (await created.json()) as {
				id: string;
				status: string;
				propertyId: string;
				roomId: string;
			};
			expect(stay).toEqual(
				expect.objectContaining({
					status: "active",
					propertyId: inventory.propertyId,
					roomId: inventory.roomId,
				}),
			);
			expect(await bedStatus(inventory.bedId)).toBe("occupied");

			// Same bed or same resident cannot be assigned twice.
			const sameBed = await request("POST", `${base}/stays`, {
				jar: staffJar,
				body: { residentProfileId: profileIds[1], bedId: inventory.bedId, startDate: "2026-12-01" },
			});
			expect(sameBed.status).toBe(409);

			// Occupied bed status cannot be edited by hand.
			const editOccupied = await request("PATCH", `${base}/beds/${inventory.bedId}`, {
				jar: staffJar,
				body: { status: "available" },
			});
			expect(editOccupied.status).toBe(409);

			// Resident sees only their own stays.
			const residentJar = await login("r1@staynest.test");
			const mine = await request("GET", `${base}/stays/mine`, { jar: residentJar });
			expect(mine.status).toBe(200);
			expect(((await mine.json()) as { items: unknown[] }).items).toHaveLength(1);
			const otherResidentJar = await login("r2@staynest.test");
			const otherMine = await request("GET", `${base}/stays/mine`, { jar: otherResidentJar });
			expect(((await otherMine.json()) as { items: unknown[] }).items).toHaveLength(0);
			const otherView = await request("GET", `${base}/stays/${stay.id}`, { jar: otherResidentJar });
			expect(otherView.status).toBe(404);
			const adminList = await request("GET", `${base}/stays`, { jar: residentJar });
			expect(adminList.status).toBe(403);

			const dashboard = await request("GET", `${base}/dashboard/resident`, { jar: residentJar });
			expect(dashboard.status).toBe(200);
			expect(await dashboard.json()).toEqual(
				expect.objectContaining({
					activeStay: expect.objectContaining({ id: stay.id }),
					property: expect.objectContaining({ foodIncluded: true }),
				}),
			);

			const admin = await request("GET", `${base}/dashboard/admin`, { jar: staffJar });
			expect(admin.status).toBe(200);
			expect(await admin.json()).toEqual(
				expect.objectContaining({
					beds: expect.objectContaining({ occupied: 1, outOfService: 1, occupancyPercent: 100 }),
					stays: { active: 1, planned: 0 },
				}),
			);

			// Active stays cannot be cancelled; they are completed and free the bed.
			const cancelActive = await request("POST", `${base}/stays/${stay.id}/cancel`, { jar: staffJar });
			expect(cancelActive.status).toBe(409);
			const early = await request("POST", `${base}/stays/${stay.id}/complete`, {
				jar: staffJar,
				body: { endDate: "2026-11-01" },
			});
			expect(early.status).toBe(400);
			const completed = await request("POST", `${base}/stays/${stay.id}/complete`, {
				jar: staffJar,
				body: { endDate: "2026-12-31" },
			});
			expect(completed.status).toBe(200);
			expect(await completed.json()).toEqual(
				expect.objectContaining({ status: "completed", endDate: "2026-12-31" }),
			);
			expect(await bedStatus(inventory.bedId)).toBe("available");
			expect(await bedStatus(inventory.secondBedId)).toBe("out_of_service");

			// Planned stays do not touch the bed; they can be cancelled or activated.
			const planned = await request("POST", `${base}/stays`, {
				jar: staffJar,
				body: {
					residentProfileId: profileIds[1],
					bedId: inventory.bedId,
					startDate: "2027-01-01",
					status: "planned",
				},
			});
			expect(planned.status).toBe(201);
			const plannedStay = (await planned.json()) as { id: string };
			expect(await bedStatus(inventory.bedId)).toBe("available");

			const cancelled = await request("POST", `${base}/stays/${plannedStay.id}/cancel`, {
				jar: staffJar,
			});
			expect(cancelled.status).toBe(200);

			const planned2 = await request("POST", `${base}/stays`, {
				jar: staffJar,
				body: {
					residentProfileId: profileIds[1],
					bedId: inventory.bedId,
					startDate: "2027-01-02",
					status: "planned",
				},
			});
			const planned2Id = ((await planned2.json()) as { id: string }).id;
			const activated = await request("POST", `${base}/stays/${planned2Id}/activate`, {
				jar: staffJar,
			});
			expect(activated.status).toBe(200);
			expect(await bedStatus(inventory.bedId)).toBe("occupied");
		});

		it("keeps an out_of_service bed out of service when its stay completes", async () => {
			const { organizationId, ownerJar } = await bootstrapOwner();
			const inventory = await createInventory(organizationId, ownerJar);
			const base = `/api/organizations/${organizationId}`;
			const applicationId = await registerAndVerify(organizationId, "r1@staynest.test");
			const approved = await request(
				"POST",
				`${base}/resident-applications/${applicationId}/approve`,
				{ jar: ownerJar },
			);
			const profileId = ((await approved.json()) as { residentProfileId: string }).residentProfileId;
			const created = await request("POST", `${base}/stays`, {
				jar: ownerJar,
				body: { residentProfileId: profileId, bedId: inventory.bedId, startDate: "2026-12-01" },
			});
			const stayId = ((await created.json()) as { id: string }).id;

			// Simulate an out-of-band change (the API itself forbids this on occupied beds).
			await env.DB.prepare("UPDATE beds SET status = 'out_of_service' WHERE id = ?")
				.bind(inventory.bedId)
				.run();
			const completed = await request("POST", `${base}/stays/${stayId}/complete`, {
				jar: ownerJar,
				body: { endDate: "2026-12-05" },
			});
			expect(completed.status).toBe(200);
			expect(await bedStatus(inventory.bedId)).toBe("out_of_service");
		});
	});

	describe("residents", () => {
		it("lets a resident read and edit only their own profile", async () => {
			const { organizationId, ownerJar } = await bootstrapOwner();
			const base = `/api/organizations/${organizationId}`;
			const applicationId = await registerAndVerify(organizationId, "r1@staynest.test");
			const approved = await request(
				"POST",
				`${base}/resident-applications/${applicationId}/approve`,
				{ jar: ownerJar },
			);
			const profileId = ((await approved.json()) as { residentProfileId: string }).residentProfileId;
			const residentJar = await login("r1@staynest.test");

			const me = await request("GET", `${base}/residents/me`, { jar: residentJar });
			expect(me.status).toBe(200);
			expect(await me.json()).toEqual(expect.objectContaining({ id: profileId }));

			const patch = await request("PATCH", `${base}/residents/me`, {
				jar: residentJar,
				body: { emergencyContactName: "Mother", emergencyContactPhone: "+91 88888 00000" },
			});
			expect(patch.status).toBe(200);
			expect(await patch.json()).toEqual(
				expect.objectContaining({ emergencyContactName: "Mother" }),
			);

			const list = await request("GET", `${base}/residents`, { jar: residentJar });
			expect(list.status).toBe(403);
			const byId = await request("GET", `${base}/residents/${profileId}`, { jar: residentJar });
			expect(byId.status).toBe(403);

			const ownerList = await request("GET", `${base}/residents?q=r1`, { jar: ownerJar });
			expect(ownerList.status).toBe(200);
			expect(((await ownerList.json()) as { items: unknown[] }).items).toHaveLength(1);
		});
	});
});
