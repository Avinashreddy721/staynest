export type UserRow = {
	id: string;
	email: string;
	full_name: string;
	phone: string | null;
	status: "active" | "disabled";
	email_verified_at: string | null;
	created_at: string;
	updated_at: string;
};

export async function findUserByEmail(
	db: D1Database,
	email: string,
): Promise<UserRow | null> {
	return db
		.prepare(
			`SELECT id, email, full_name, phone, status, email_verified_at, created_at, updated_at
			FROM users
			WHERE email = ?`,
		)
		.bind(email)
		.first<UserRow>();
}

export async function findUserById(
	db: D1Database,
	userId: string,
): Promise<UserRow | null> {
	return db
		.prepare(
			`SELECT id, email, full_name, phone, status, email_verified_at, created_at, updated_at
			FROM users
			WHERE id = ?`,
		)
		.bind(userId)
		.first<UserRow>();
}

export function insertUserStatement(
	db: D1Database,
	input: {
		id: string;
		email: string;
		fullName: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO users (id, email, full_name)
			VALUES (?, ?, ?)`,
		)
		.bind(input.id, input.email, input.fullName);
}

/**
 * Bootstrap-only insert: creates a pre-verified user, and only when the
 * organization created in the same batch actually exists (race guard).
 */
export function insertVerifiedUserForOrganizationStatement(
	db: D1Database,
	input: {
		id: string;
		email: string;
		fullName: string;
		verifiedAt: string;
		organizationId: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO users (id, email, full_name, email_verified_at)
			SELECT ?1, ?2, ?3, ?4
			WHERE EXISTS (SELECT 1 FROM organizations WHERE id = ?5)`,
		)
		.bind(input.id, input.email, input.fullName, input.verifiedAt, input.organizationId);
}

export function markEmailVerifiedStatement(
	db: D1Database,
	userId: string,
	verifiedAt: string,
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE users
			SET email_verified_at = COALESCE(email_verified_at, ?)
			WHERE id = ?`,
		)
		.bind(verifiedAt, userId);
}
