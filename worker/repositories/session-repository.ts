export type SessionRow = {
	id: string;
	user_id: string;
	token_hash: string;
	created_at: string;
	expires_at: string;
	last_seen_at: string;
	revoked_at: string | null;
};

export async function findSessionByTokenHash(
	db: D1Database,
	tokenHash: string,
): Promise<SessionRow | null> {
	return db
		.prepare(
			`SELECT id, user_id, token_hash, created_at, expires_at, last_seen_at, revoked_at
			FROM sessions
			WHERE token_hash = ?`,
		)
		.bind(tokenHash)
		.first<SessionRow>();
}

export function insertSessionStatement(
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
			`INSERT INTO sessions (id, user_id, token_hash, expires_at)
			VALUES (?, ?, ?, ?)`,
		)
		.bind(input.id, input.userId, input.tokenHash, input.expiresAt);
}

export async function touchSession(
	db: D1Database,
	sessionId: string,
	lastSeenAt: string,
): Promise<void> {
	await db
		.prepare(
			`UPDATE sessions
			SET last_seen_at = ?
			WHERE id = ?`,
		)
		.bind(lastSeenAt, sessionId)
		.run();
}

export async function revokeSession(
	db: D1Database,
	sessionId: string,
	revokedAt: string,
): Promise<void> {
	await db
		.prepare(
			`UPDATE sessions
			SET revoked_at = ?
			WHERE id = ?
				AND revoked_at IS NULL`,
		)
		.bind(revokedAt, sessionId)
		.run();
}

export function revokeAllSessionsForUserStatement(
	db: D1Database,
	userId: string,
	revokedAt: string,
	exceptSessionId?: string,
): D1PreparedStatement {
	if (exceptSessionId) {
		return db
			.prepare(
				`UPDATE sessions
				SET revoked_at = ?
				WHERE user_id = ?
					AND revoked_at IS NULL
					AND id != ?`,
			)
			.bind(revokedAt, userId, exceptSessionId);
	}

	return db
		.prepare(
			`UPDATE sessions
			SET revoked_at = ?
			WHERE user_id = ?
				AND revoked_at IS NULL`,
		)
		.bind(revokedAt, userId);
}

export async function revokeAllSessionsForUser(
	db: D1Database,
	userId: string,
	revokedAt: string,
	exceptSessionId?: string,
): Promise<void> {
	await revokeAllSessionsForUserStatement(db, userId, revokedAt, exceptSessionId).run();
}
