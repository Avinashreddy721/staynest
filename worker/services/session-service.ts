import {
	type AppEnvironmentName,
	resolveAppEnv,
	resolveSessionTtlSeconds,
} from "../config/auth.ts";
import { addSecondsIso, generateToken, nowIso, sha256Hex } from "../lib/crypto.ts";
import { UnauthorizedError } from "../lib/errors.ts";
import {
	findSessionByTokenHash,
	insertSessionStatement,
	revokeSession,
	touchSession,
	type SessionRow,
} from "../repositories/session-repository.ts";
import { findUserById, type UserRow } from "../repositories/user-repository.ts";

export type AuthenticatedSession = {
	session: SessionRow;
	user: UserRow;
	rawToken: string;
};

export async function createSession(
	db: D1Database,
	userId: string,
	sessionTtlSeconds: number,
): Promise<{ sessionId: string; rawToken: string; expiresAt: string }> {
	const sessionId = crypto.randomUUID();
	const rawToken = generateToken();
	const tokenHash = await sha256Hex(rawToken);
	const expiresAt = addSecondsIso(sessionTtlSeconds);

	await insertSessionStatement(db, {
		id: sessionId,
		userId,
		tokenHash,
		expiresAt,
	}).run();

	return { sessionId, rawToken, expiresAt };
}

export async function resolveSessionFromToken(
	db: D1Database,
	rawToken: string | undefined,
): Promise<AuthenticatedSession> {
	if (!rawToken) {
		throw new UnauthorizedError();
	}

	const tokenHash = await sha256Hex(rawToken);
	const session = await findSessionByTokenHash(db, tokenHash);
	if (!session || session.revoked_at) {
		throw new UnauthorizedError();
	}

	const now = nowIso();
	if (session.expires_at <= now) {
		throw new UnauthorizedError();
	}

	const user = await findUserById(db, session.user_id);
	if (!user || user.status !== "active") {
		throw new UnauthorizedError();
	}

	await touchSession(db, session.id, now);

	return { session, user, rawToken };
}

export async function revokeCurrentSession(
	db: D1Database,
	sessionId: string,
): Promise<void> {
	await revokeSession(db, sessionId, nowIso());
}

export function sessionTtlFromEnv(env: Env): number {
	return resolveSessionTtlSeconds(env.SESSION_TTL_SECONDS);
}

export function appEnvFromBindings(env: Env): AppEnvironmentName {
	return resolveAppEnv(env.APP_ENV);
}
