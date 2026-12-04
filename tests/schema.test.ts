import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const org = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const ownerUser = "33333333-3333-4333-8333-333333333333";
const applicantUser = "33333333-3333-4333-8333-333333333334";
const secondApplicant = "33333333-3333-4333-8333-333333333335";
const ownerMember = "44444444-4444-4444-8444-444444444444";
const residentMember = "44444444-4444-4444-8444-444444444445";
const property = "55555555-5555-4555-8555-555555555555";
const otherProperty = "66666666-6666-4666-8666-666666666666";
const room = "77777777-7777-4777-8777-777777777777";
const otherRoom = "77777777-7777-4777-8777-777777777778";
const bed = "88888888-8888-4888-8888-888888888888";
const bedB = "88888888-8888-4888-8888-888888888889";
const applicationId = "99999999-9999-4999-8999-999999999991";
const applicationId2 = "99999999-9999-4999-8999-999999999992";
const profileId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const profileId2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const stayId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const stayId2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const sessionId = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const verifyTokenId = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const resetTokenId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
const fileId = "ffffffff-ffff-4fff-8fff-fffffffffff1";

const tokenHashA = "a".repeat(64);
const tokenHashB = "b".repeat(64);
const tokenHashC = "c".repeat(64);

async function seedBaseTenant() {
	await env.DB.prepare("INSERT INTO organizations (id, name, slug) VALUES (?, ?, ?)")
		.bind(org, "StayNest Demo", "staynest-demo")
		.run();
	await env.DB.prepare("INSERT INTO organizations (id, name, slug) VALUES (?, ?, ?)")
		.bind(other, "Other PG", "other-pg")
		.run();
	await env.DB.prepare("INSERT INTO users (id, email, full_name) VALUES (?, ?, ?)")
		.bind(ownerUser, "owner@example.com", "Asha Rao")
		.run();
	await env.DB.prepare("INSERT INTO users (id, email, full_name) VALUES (?, ?, ?)")
		.bind(applicantUser, "resident@example.com", "Ravi Kumar")
		.run();
	await env.DB.prepare(
		"INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES (?, ?, ?, ?)",
	)
		.bind(ownerMember, org, ownerUser, "owner")
		.run();
	await env.DB.prepare(
		"INSERT INTO properties (id, organization_id, name, code, accommodation_gender, country_code) VALUES (?, ?, ?, ?, ?, ?)",
	)
		.bind(property, org, "Main PG", "main", "women", "IN")
		.run();
	await env.DB.prepare(
		"INSERT INTO properties (id, organization_id, name, code, accommodation_gender) VALUES (?, ?, ?, ?, ?)",
	)
		.bind(otherProperty, other, "Other House", "main", "men")
		.run();
	await env.DB.prepare(
		"INSERT INTO rooms (id, organization_id, property_id, name, code, accommodation_gender) VALUES (?, ?, ?, ?, ?, ?)",
	)
		.bind(room, org, property, "Room 101", "101", "women")
		.run();
	await env.DB.prepare(
		"INSERT INTO rooms (id, organization_id, property_id, name, code, accommodation_gender) VALUES (?, ?, ?, ?, ?, ?)",
	)
		.bind(otherRoom, other, otherProperty, "Room 1", "1", "men")
		.run();
	await env.DB.prepare("INSERT INTO beds (id, organization_id, room_id, label) VALUES (?, ?, ?, ?)")
		.bind(bed, org, room, "a")
		.run();
	await env.DB.prepare("INSERT INTO beds (id, organization_id, room_id, label) VALUES (?, ?, ?, ?)")
		.bind(bedB, org, room, "b")
		.run();
}

async function approveApplicantAsResident(profile = profileId, user = applicantUser, member = residentMember) {
	const verifiedAt = await env.DB.prepare(
		"SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS now",
	).first<{ now: string }>();
	await env.DB.prepare(
		"UPDATE users SET email_verified_at = ? WHERE id = ?",
	)
		.bind(verifiedAt!.now, user)
		.run();
	await env.DB.prepare(
		"INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES (?, ?, ?, ?)",
	)
		.bind(member, org, user, "resident")
		.run();
	await env.DB.prepare(
		"INSERT INTO resident_profiles (id, organization_id, user_id) VALUES (?, ?, ?)",
	)
		.bind(profile, org, user)
		.run();
}

describe("local D1 schema", { concurrent: false }, () => {
	beforeEach(async () => {
		await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
	});

	afterEach(async () => {
		await reset();
	});

	it("creates phase 1 tables plus auth, onboarding, reset, and file tables", async () => {
		const { results } = await env.DB.prepare(
			`SELECT name
			FROM sqlite_master
			WHERE type = 'table'
				AND name IN (
					'beds',
					'email_verification_tokens',
					'organization_files',
					'organization_memberships',
					'organizations',
					'password_reset_tokens',
					'properties',
					'resident_applications',
					'resident_profiles',
					'rooms',
					'sessions',
					'stays',
					'user_credentials',
					'users'
				)
			ORDER BY name`,
		).all<{ name: string }>();

		expect(results.map((row) => row.name)).toEqual([
			"beds",
			"email_verification_tokens",
			"organization_files",
			"organization_memberships",
			"organizations",
			"password_reset_tokens",
			"properties",
			"resident_applications",
			"resident_profiles",
			"rooms",
			"sessions",
			"stays",
			"user_credentials",
			"users",
		]);

		const columns = await env.DB.prepare("PRAGMA table_info(users)").all<{ name: string }>();
		expect(columns.results.some((column) => column.name === "email_verified_at")).toBe(true);

		const indexes = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?",
		)
			.bind("uq_beds_organization_id")
			.first<{ name: string }>();
		expect(indexes?.name).toBe("uq_beds_organization_id");
	});

	it("accepts valid tenant data and rejects cross-organization rooms", async () => {
		await seedBaseTenant();

		await expect(
			env.DB.prepare(
				"INSERT INTO rooms (id, organization_id, property_id, name, code, accommodation_gender) VALUES (?, ?, ?, ?, ?, ?)",
			)
				.bind("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", org, otherProperty, "Wrong", "x", "men")
				.run(),
		).rejects.toThrow();

		await expect(
			env.DB.prepare(
				"INSERT INTO rooms (id, organization_id, property_id, name, code, accommodation_gender) VALUES (?, ?, ?, ?, ?, ?)",
			)
				.bind("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", org, property, "Room 102", "102", "men")
				.run(),
		).rejects.toThrow();

		await expect(
			env.DB.prepare("INSERT INTO beds (id, organization_id, room_id, label) VALUES (?, ?, ?, ?)")
				.bind("cccccccc-cccc-4ccc-8ccc-cccccccccccc", org, room, "a")
				.run(),
		).rejects.toThrow();

		await expect(
			env.DB.prepare("DELETE FROM organizations WHERE id = ?").bind(org).run(),
		).rejects.toThrow();

		await expect(
			env.DB.prepare(
				"INSERT INTO properties (id, organization_id, name, code, accommodation_gender, country_code) VALUES (?, ?, ?, ?, ?, ?)",
			)
				.bind("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", org, "Bad Country", "bad-country", "women", "in")
				.run(),
		).rejects.toThrow();
	});

	it("rejects duplicate emails and allows membership in multiple organizations", async () => {
		await seedBaseTenant();

		await expect(
			env.DB.prepare("INSERT INTO users (id, email, full_name) VALUES (?, ?, ?)")
				.bind(secondApplicant, "owner@example.com", "Duplicate")
				.run(),
		).rejects.toThrow();

		await env.DB.prepare(
			"INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES (?, ?, ?, ?)",
		)
			.bind("44444444-4444-4444-8444-444444444499", other, ownerUser, "staff")
			.run();

		const memberships = await env.DB.prepare(
			"SELECT COUNT(*) AS count FROM organization_memberships WHERE user_id = ?",
		)
			.bind(ownerUser)
			.first<{ count: number }>();
		expect(memberships?.count).toBe(2);
	});

	it("stores credentials, sessions, and email verification tokens with hash-only secrets", async () => {
		await seedBaseTenant();

		await env.DB.prepare(
			"INSERT INTO user_credentials (user_id, password_hash, password_algorithm) VALUES (?, ?, ?)",
		)
			.bind(applicantUser, "pbkdf2-hash-placeholder", "pbkdf2-sha256-v1")
			.run();

		await env.DB.prepare(
			`INSERT INTO sessions (id, user_id, token_hash, expires_at)
			VALUES (?, ?, ?, ?)`,
		)
			.bind(sessionId, applicantUser, tokenHashA, "2099-01-01T00:00:00.000Z")
			.run();

		await env.DB.prepare(
			`INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
			VALUES (?, ?, ?, ?)`,
		)
			.bind(verifyTokenId, applicantUser, tokenHashB, "2099-01-01T00:00:00.000Z")
			.run();

		await expect(
			env.DB.prepare(
				`INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
				VALUES (?, ?, ?, ?)`,
			)
				.bind(
					"dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
					applicantUser,
					tokenHashC,
					"2099-01-01T00:00:00.000Z",
				)
				.run(),
		).rejects.toThrow();

		const usedAt = await env.DB.prepare(
			"SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS now",
		).first<{ now: string }>();

		await env.DB.prepare(
			"UPDATE email_verification_tokens SET used_at = ? WHERE id = ?",
		)
			.bind(usedAt!.now, verifyTokenId)
			.run();

		await env.DB.prepare(
			`INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
			VALUES (?, ?, ?, ?)`,
		)
			.bind(
				"dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
				applicantUser,
				tokenHashC,
				"2099-01-01T00:00:00.000Z",
			)
			.run();

		await env.DB.prepare("UPDATE sessions SET revoked_at = ? WHERE id = ?")
			.bind(usedAt!.now, sessionId)
			.run();
	});

	it("enforces pending applications, approval history, and reapplication after rejection", async () => {
		await seedBaseTenant();

		await env.DB.prepare(
			`INSERT INTO resident_applications (
				id, organization_id, user_id, requested_property_id, status
			) VALUES (?, ?, ?, ?, 'pending')`,
		)
			.bind(applicationId, org, applicantUser, property)
			.run();

		await expect(
			env.DB.prepare(
				`INSERT INTO resident_applications (
					id, organization_id, user_id, status
				) VALUES (?, ?, ?, 'pending')`,
			)
				.bind(applicationId2, org, applicantUser)
				.run(),
		).rejects.toThrow();

		const reviewedAt = await env.DB.prepare(
			"SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS now",
		).first<{ now: string }>();

		await env.DB.prepare(
			`UPDATE resident_applications
			SET status = 'rejected',
				reviewed_by_user_id = ?,
				reviewed_at = ?,
				rejection_reason = ?
			WHERE id = ?`,
		)
			.bind(ownerUser, reviewedAt!.now, "Incomplete details", applicationId)
			.run();

		await env.DB.prepare(
			`INSERT INTO resident_applications (
				id, organization_id, user_id, status
			) VALUES (?, ?, ?, 'pending')`,
		)
			.bind(applicationId2, org, applicantUser)
			.run();

		const history = await env.DB.prepare(
			"SELECT COUNT(*) AS count FROM resident_applications WHERE organization_id = ? AND user_id = ?",
		)
			.bind(org, applicantUser)
			.first<{ count: number }>();
		expect(history?.count).toBe(2);
	});

	it("creates resident profile only with membership and blocks duplicate profiles", async () => {
		await seedBaseTenant();

		await expect(
			env.DB.prepare(
				"INSERT INTO resident_profiles (id, organization_id, user_id) VALUES (?, ?, ?)",
			)
				.bind(profileId, org, applicantUser)
				.run(),
		).rejects.toThrow();

		await approveApplicantAsResident();

		await expect(
			env.DB.prepare(
				"INSERT INTO resident_profiles (id, organization_id, user_id) VALUES (?, ?, ?)",
			)
				.bind("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9", org, applicantUser)
				.run(),
		).rejects.toThrow();
	});

	it("rejects invalid stay hierarchy and duplicate active bed assignment", async () => {
		await seedBaseTenant();
		await approveApplicantAsResident();

		await env.DB.prepare("INSERT INTO users (id, email, full_name) VALUES (?, ?, ?)")
			.bind(secondApplicant, "second@example.com", "Second Resident")
			.run();
		await approveApplicantAsResident(
			profileId2,
			secondApplicant,
			"44444444-4444-4444-8444-444444444446",
		);

		await expect(
			env.DB.prepare(
				`INSERT INTO stays (
					id, organization_id, resident_profile_id, property_id, room_id, bed_id, start_date, status
				) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
			)
				.bind(stayId, org, profileId, property, otherRoom, bed, "2026-12-04")
				.run(),
		).rejects.toThrow();

		await env.DB.prepare(
			`INSERT INTO stays (
				id, organization_id, resident_profile_id, property_id, room_id, bed_id, start_date, status
			) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
		)
			.bind(stayId, org, profileId, property, room, bed, "2026-12-04")
			.run();

		await expect(
			env.DB.prepare(
				`INSERT INTO stays (
					id, organization_id, resident_profile_id, property_id, room_id, bed_id, start_date, status
				) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
			)
				.bind(stayId2, org, profileId2, property, room, bed, "2026-12-04")
				.run(),
		).rejects.toThrow();

		await env.DB.prepare(
			`UPDATE stays
			SET status = 'completed', end_date = ?
			WHERE id = ?`,
		)
			.bind("2026-12-20", stayId)
			.run();

		await env.DB.prepare(
			`INSERT INTO stays (
				id, organization_id, resident_profile_id, property_id, room_id, bed_id, start_date, status
			) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
		)
			.bind(stayId2, org, profileId2, property, room, bed, "2026-12-21")
			.run();
	});

	it("stores password reset tokens and organization file metadata with category rules", async () => {
		await seedBaseTenant();
		await approveApplicantAsResident();

		await env.DB.prepare(
			`INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
			VALUES (?, ?, ?, ?)`,
		)
			.bind(resetTokenId, applicantUser, tokenHashA, "2099-01-01T00:00:00.000Z")
			.run();

		await expect(
			env.DB.prepare(
				`INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
				VALUES (?, ?, ?, ?)`,
			)
				.bind(
					"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2",
					applicantUser,
					tokenHashB,
					"2099-01-01T00:00:00.000Z",
				)
				.run(),
		).rejects.toThrow();

		await env.DB.prepare(
			`INSERT INTO organization_files (
				id, organization_id, uploaded_by_user_id, category, object_key,
				original_filename, content_type, size_bytes
			) VALUES (?, ?, ?, 'organization_logo', ?, ?, ?, ?)`,
		)
			.bind(
				fileId,
				org,
				ownerUser,
				`${org}/logos/brand.png`,
				"brand.png",
				"image/png",
				2048,
			)
			.run();

		await expect(
			env.DB.prepare(
				`INSERT INTO organization_files (
					id, organization_id, uploaded_by_user_id, category, object_key,
					original_filename, content_type, size_bytes
				) VALUES (?, ?, ?, 'property_image', ?, ?, ?, ?)`,
			)
				.bind(
					"ffffffff-ffff-4fff-8fff-fffffffffff2",
					org,
					ownerUser,
					`${org}/properties/missing.jpg`,
					"missing.jpg",
					"image/jpeg",
					1024,
				)
				.run(),
		).rejects.toThrow();

		await env.DB.prepare(
			`INSERT INTO organization_files (
				id, organization_id, uploaded_by_user_id, category, property_id, object_key,
				original_filename, content_type, size_bytes
			) VALUES (?, ?, ?, 'property_image', ?, ?, ?, ?, ?)`,
		)
			.bind(
				"ffffffff-ffff-4fff-8fff-fffffffffff2",
				org,
				ownerUser,
				property,
				`${org}/properties/${property}/main.jpg`,
				"main.jpg",
				"image/jpeg",
				4096,
			)
			.run();

		await env.DB.prepare(
			`INSERT INTO organization_files (
				id, organization_id, uploaded_by_user_id, category, resident_profile_id, object_key,
				original_filename, content_type, size_bytes
			) VALUES (?, ?, ?, 'resident_document', ?, ?, ?, ?, ?)`,
		)
			.bind(
				"ffffffff-ffff-4fff-8fff-fffffffffff3",
				org,
				ownerUser,
				profileId,
				`${org}/residents/${profileId}/id.pdf`,
				"id.pdf",
				"application/pdf",
				8192,
			)
			.run();

		await expect(
			env.DB.prepare(
				`INSERT INTO organization_files (
					id, organization_id, uploaded_by_user_id, category, object_key,
					original_filename, content_type, size_bytes
				) VALUES (?, ?, ?, 'organization_logo', ?, ?, ?, ?)`,
			)
				.bind(
					"ffffffff-ffff-4fff-8fff-fffffffffff4",
					org,
					ownerUser,
					`${org}/logos/brand.png`,
					"brand-copy.png",
					"image/png",
					100,
				)
				.run(),
		).rejects.toThrow();
	});

	it("keeps foreign keys enabled and blocks cross-organization file links", async () => {
		await seedBaseTenant();
		await approveApplicantAsResident();

		const fk = await env.DB.prepare("PRAGMA foreign_keys").first<{ foreign_keys: number }>();
		expect(fk?.foreign_keys).toBe(1);

		await expect(
			env.DB.prepare(
				`INSERT INTO organization_files (
					id, organization_id, uploaded_by_user_id, category, property_id, object_key,
					original_filename, content_type, size_bytes
				) VALUES (?, ?, ?, 'property_image', ?, ?, ?, ?, ?)`,
			)
				.bind(
					fileId,
					org,
					ownerUser,
					otherProperty,
					`${org}/bad.jpg`,
					"bad.jpg",
					"image/jpeg",
					100,
				)
				.run(),
		).rejects.toThrow();
	});
});
