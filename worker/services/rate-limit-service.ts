import { addSecondsIso, nowIso, sha256Hex } from "../lib/crypto.ts";
import { TooManyRequestsError } from "../lib/errors.ts";

export type RateLimitPolicy = {
	limit: number;
	windowSeconds: number;
};

export type RateLimitEnv = {
	db: D1Database;
};

/**
 * D1-backed rate limiter for the low-traffic MVP.
 *
 * Uses an UPSERT on (bucket, identity_hash). Identity values are hashed so
 * raw emails/IPs are not stored in plaintext. Old windows reset when expired.
 *
 * Limitations: concurrent requests for the same identity can race under load;
 * revisit (Durable Object or specialized limiter) before substantial traffic.
 */
export async function enforceRateLimit(
	env: RateLimitEnv,
	bucket: string,
	identity: string,
	policy: RateLimitPolicy,
): Promise<void> {
	const identityHash = await sha256Hex(`${bucket}:${identity}`);
	const now = nowIso();
	const expiresAt = addSecondsIso(policy.windowSeconds);

	// Best-effort cleanup of expired rows (keeps the table from growing forever).
	await env.db
		.prepare("DELETE FROM auth_rate_limits WHERE expires_at <= ?")
		.bind(now)
		.run();

	const row = await env.db
		.prepare(
			`INSERT INTO auth_rate_limits (
				bucket, identity_hash, window_started_at, hit_count, expires_at
			) VALUES (?, ?, ?, 1, ?)
			ON CONFLICT(bucket, identity_hash) DO UPDATE SET
				hit_count = CASE
					WHEN auth_rate_limits.expires_at <= excluded.window_started_at THEN 1
					ELSE auth_rate_limits.hit_count + 1
				END,
				window_started_at = CASE
					WHEN auth_rate_limits.expires_at <= excluded.window_started_at
						THEN excluded.window_started_at
					ELSE auth_rate_limits.window_started_at
				END,
				expires_at = CASE
					WHEN auth_rate_limits.expires_at <= excluded.window_started_at
						THEN excluded.expires_at
					ELSE auth_rate_limits.expires_at
				END
			RETURNING hit_count`,
		)
		.bind(bucket, identityHash, now, expiresAt)
		.first<{ hit_count: number }>();

	if (!row || row.hit_count > policy.limit) {
		throw new TooManyRequestsError("Too many requests. Try again later.");
	}
}

/** @deprecated Memory limiter removed; kept for test compatibility no-op. */
export function clearMemoryRateLimits(): void {
	// D1-backed limiter has no process memory state.
}
