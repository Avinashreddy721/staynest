export type EmailVerificationTokenRow = {
	id: string;
	user_id: string;
	token_hash: string;
	created_at: string;
	expires_at: string;
	used_at: string | null;
};

export async function findEmailVerificationByHash(
	db: D1Database,
	tokenHash: string,
): Promise<EmailVerificationTokenRow | null> {
	return db
		.prepare(
			`SELECT id, user_id, token_hash, created_at, expires_at, used_at
			FROM email_verification_tokens
			WHERE token_hash = ?`,
		)
		.bind(tokenHash)
		.first<EmailVerificationTokenRow>();
}

export function consumeOpenEmailVerificationTokensStatement(
	db: D1Database,
	userId: string,
	usedAt: string,
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE email_verification_tokens
			SET used_at = ?
			WHERE user_id = ?
				AND used_at IS NULL`,
		)
		.bind(usedAt, userId);
}

export function insertEmailVerificationTokenStatement(
	db: D1Database,
	input: {
		id: string;
		userId: string;
		tokenHash: string;
		expiresAt: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
			VALUES (?, ?, ?, ?)`,
		)
		.bind(input.id, input.userId, input.tokenHash, input.expiresAt);
}

export function markEmailVerificationUsedStatement(
	db: D1Database,
	tokenId: string,
	usedAt: string,
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE email_verification_tokens
			SET used_at = ?
			WHERE id = ?
				AND used_at IS NULL`,
		)
		.bind(usedAt, tokenId);
}
