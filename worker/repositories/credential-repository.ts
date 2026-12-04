export type CredentialRow = {
	user_id: string;
	password_hash: string;
	password_algorithm: string;
	password_changed_at: string;
	created_at: string;
	updated_at: string;
};

export async function findCredentialsByUserId(
	db: D1Database,
	userId: string,
): Promise<CredentialRow | null> {
	return db
		.prepare(
			`SELECT user_id, password_hash, password_algorithm, password_changed_at, created_at, updated_at
			FROM user_credentials
			WHERE user_id = ?`,
		)
		.bind(userId)
		.first<CredentialRow>();
}

export function insertCredentialsStatement(
	db: D1Database,
	input: {
		userId: string;
		passwordHash: string;
		passwordAlgorithm: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO user_credentials (user_id, password_hash, password_algorithm)
			VALUES (?, ?, ?)`,
		)
		.bind(input.userId, input.passwordHash, input.passwordAlgorithm);
}

export function updateCredentialsStatement(
	db: D1Database,
	input: {
		userId: string;
		passwordHash: string;
		passwordAlgorithm: string;
		changedAt: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE user_credentials
			SET password_hash = ?,
				password_algorithm = ?,
				password_changed_at = ?
			WHERE user_id = ?`,
		)
		.bind(
			input.passwordHash,
			input.passwordAlgorithm,
			input.changedAt,
			input.userId,
		);
}
