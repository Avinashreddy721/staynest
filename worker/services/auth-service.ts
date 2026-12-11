import {
	EMAIL_VERIFICATION_TTL_SECONDS,
	PASSWORD_RESET_TTL_SECONDS,
	RATE_LIMITS,
	resolveAllowedOrigins,
	type AppEnvironmentName,
} from "../config/auth.ts";
import { addSecondsIso, generateToken, nowIso, sha256Hex } from "../lib/crypto.ts";
import {
	ConflictError,
	ForbiddenError,
	UnauthorizedError,
	ValidationAppError,
} from "../lib/errors.ts";
import type { AuthUserResponse, MessageResponse } from "../../shared/types/auth.ts";
import {
	findCredentialsByUserId,
	insertCredentialsStatement,
	updateCredentialsStatement,
} from "../repositories/credential-repository.ts";
import {
	consumeOpenEmailVerificationTokensStatement,
	findEmailVerificationByHash,
	insertEmailVerificationTokenStatement,
	markEmailVerificationUsedStatement,
} from "../repositories/email-verification-repository.ts";
import { listMembershipsForUser } from "../repositories/membership-repository.ts";
import {
	findOrganizationById,
	propertyBelongsToOrganization,
} from "../repositories/organization-repository.ts";
import {
	consumeOpenPasswordResetTokensStatement,
	findPasswordResetByHash,
	insertPasswordResetTokenStatement,
	markPasswordResetUsedStatement,
} from "../repositories/password-reset-repository.ts";
import {
	insertResidentApplicationStatement,
	type ApplicationDetailsInput,
} from "../repositories/resident-application-repository.ts";
import { revokeAllSessionsForUserStatement } from "../repositories/session-repository.ts";
import {
	findUserByEmail,
	findUserById,
	insertUserStatement,
	markEmailVerifiedStatement,
	type UserRow,
} from "../repositories/user-repository.ts";
import {
	createEmailProvider,
	sendPasswordResetEmail,
	sendVerificationEmail,
	type EmailProvider,
} from "./email-service.ts";
import {
	hashPassword,
	needsPasswordRehash,
	validatePasswordPolicy,
	verifyPassword,
} from "./password-service.ts";
import { enforceRateLimit } from "./rate-limit-service.ts";
import {
	appEnvFromBindings,
	createSession,
	sessionTtlFromEnv,
} from "./session-service.ts";

export type AuthServiceContext = {
	db: D1Database;
	appEnv: AppEnvironmentName;
	sessionTtlSeconds: number;
	allowedOrigins: string[];
	emailProvider: EmailProvider;
	clientIp: string;
};

export function createAuthContext(env: Env, request: Request): AuthServiceContext {
	const appEnv = appEnvFromBindings(env);
	return {
		db: env.DB,
		appEnv,
		sessionTtlSeconds: sessionTtlFromEnv(env),
		allowedOrigins: resolveAllowedOrigins(env.ALLOWED_ORIGINS),
		emailProvider: createEmailProvider(appEnv),
		clientIp: request.headers.get("CF-Connecting-IP") ?? "local",
	};
}

export function normalizeEmail(email: string): string {
	return email.trim().toLowerCase();
}

function toAuthUser(user: UserRow, memberships: Awaited<ReturnType<typeof listMembershipsForUser>>): AuthUserResponse {
	return {
		id: user.id,
		email: user.email,
		fullName: user.full_name,
		emailVerified: user.email_verified_at !== null,
		status: user.status,
		memberships: memberships.map((membership) => ({
			organizationId: membership.organization_id,
			organizationName: membership.organization_name,
			organizationSlug: membership.organization_slug,
			role: membership.role,
			status: membership.status,
		})),
	};
}

export async function buildAuthUserResponse(
	db: D1Database,
	user: UserRow,
): Promise<AuthUserResponse> {
	const memberships = await listMembershipsForUser(db, user.id);
	return toAuthUser(user, memberships);
}

export async function issueVerificationToken(
	ctx: AuthServiceContext,
	userId: string,
	email: string,
): Promise<void> {
	const rawToken = generateToken();
	const tokenHash = await sha256Hex(rawToken);
	const now = nowIso();
	const expiresAt = addSecondsIso(EMAIL_VERIFICATION_TTL_SECONDS);

	await ctx.db.batch([
		consumeOpenEmailVerificationTokensStatement(ctx.db, userId, now),
		insertEmailVerificationTokenStatement(ctx.db, {
			id: crypto.randomUUID(),
			userId,
			tokenHash,
			expiresAt,
		}),
	]);

	await sendVerificationEmail(ctx.emailProvider, email, rawToken);
}

export type RegisterInput = {
	fullName: string;
	email: string;
	password: string;
	organizationId: string;
	requestedPropertyId?: string | null;
	details?: ApplicationDetailsInput;
};

export type SessionIssue = {
	rawToken: string;
	sessionId: string;
};

export async function registerUser(
	ctx: AuthServiceContext,
	input: RegisterInput,
): Promise<{ user: AuthUserResponse; message: string }> {
	const email = normalizeEmail(input.email);
	await enforceRateLimit(
		{ db: ctx.db },
		"register",
		`${ctx.clientIp}:${email}`,
		RATE_LIMITS.register,
	);

	validatePasswordPolicy(input.password);

	const organization = await findOrganizationById(ctx.db, input.organizationId);
	if (!organization || organization.status !== "active") {
		throw new ValidationAppError("Organization is not available");
	}

	if (input.requestedPropertyId) {
		const belongs = await propertyBelongsToOrganization(
			ctx.db,
			input.organizationId,
			input.requestedPropertyId,
		);
		if (!belongs) {
			throw new ValidationAppError("Property does not belong to the organization");
		}
	}

	const existing = await findUserByEmail(ctx.db, email);
	if (existing) {
		throw new ConflictError("Unable to complete registration");
	}

	const password = await hashPassword(input.password);
	const userId = crypto.randomUUID();
	const applicationId = crypto.randomUUID();

	try {
		await ctx.db.batch([
			insertUserStatement(ctx.db, {
				id: userId,
				email,
				fullName: input.fullName.trim(),
			}),
			insertCredentialsStatement(ctx.db, {
				userId,
				passwordHash: password.passwordHash,
				passwordAlgorithm: password.passwordAlgorithm,
			}),
			insertResidentApplicationStatement(ctx.db, {
				id: applicationId,
				organizationId: input.organizationId,
				userId,
				requestedPropertyId: input.requestedPropertyId ?? null,
				details: input.details,
			}),
		]);
	} catch (error) {
		const message = error instanceof Error ? error.message : "";
		if (message.includes("UNIQUE")) {
			throw new ConflictError("Unable to complete registration");
		}
		throw error;
	}

	await issueVerificationToken(ctx, userId, email);

	const user = await findUserById(ctx.db, userId);
	if (!user) {
		throw new Error("registered user missing");
	}

	return {
		user: await buildAuthUserResponse(ctx.db, user),
		message: "Registration successful. Check your email to verify your account.",
	};
}

export async function verifyEmail(
	ctx: AuthServiceContext,
	token: string,
): Promise<MessageResponse> {
	await enforceRateLimit(
		{ db: ctx.db },
		"verify-email",
		`${ctx.clientIp}:${token.slice(0, 8)}`,
		RATE_LIMITS.verifyEmail,
	);

	const tokenHash = await sha256Hex(token);
	const row = await findEmailVerificationByHash(ctx.db, tokenHash);
	if (!row || row.used_at || row.expires_at <= nowIso()) {
		throw new ValidationAppError("Invalid or expired verification token");
	}

	const usedAt = nowIso();
	const batch = await ctx.db.batch([
		markEmailVerificationUsedStatement(ctx.db, row.id, usedAt),
		markEmailVerifiedStatement(ctx.db, row.user_id, usedAt),
	]);

	const consume = batch[0];
	if (!consume.success || (consume.meta.changes ?? 0) === 0) {
		throw new ValidationAppError("Invalid or expired verification token");
	}

	return { message: "Email verified successfully" };
}

export async function resendVerification(
	ctx: AuthServiceContext,
	emailInput: string,
): Promise<MessageResponse> {
	const email = normalizeEmail(emailInput);
	await enforceRateLimit(
		{ db: ctx.db },
		"resend-verification",
		`${ctx.clientIp}:${email}`,
		RATE_LIMITS.resendVerification,
	);

	const generic: MessageResponse = {
		message: "If that account needs verification, a new email has been sent.",
	};

	const user = await findUserByEmail(ctx.db, email);
	if (!user || user.email_verified_at) {
		return generic;
	}

	await issueVerificationToken(ctx, user.id, user.email);
	return generic;
}

export async function loginUser(
	ctx: AuthServiceContext,
	emailInput: string,
	password: string,
): Promise<{ user: AuthUserResponse; session: SessionIssue }> {
	const email = normalizeEmail(emailInput);
	await enforceRateLimit(
		{ db: ctx.db },
		"login",
		`${ctx.clientIp}:${email}`,
		RATE_LIMITS.login,
	);

	const genericAuthError = () => new UnauthorizedError("Invalid email or password");

	const user = await findUserByEmail(ctx.db, email);
	if (!user || user.status !== "active") {
		throw genericAuthError();
	}

	const credentials = await findCredentialsByUserId(ctx.db, user.id);
	if (!credentials) {
		throw genericAuthError();
	}

	const valid = await verifyPassword(password, {
		passwordHash: credentials.password_hash,
		passwordAlgorithm: credentials.password_algorithm,
	});
	if (!valid) {
		throw genericAuthError();
	}

	if (needsPasswordRehash(credentials.password_algorithm)) {
		const upgraded = await hashPassword(password);
		await updateCredentialsStatement(ctx.db, {
			userId: user.id,
			passwordHash: upgraded.passwordHash,
			passwordAlgorithm: upgraded.passwordAlgorithm,
			changedAt: nowIso(),
		}).run();
	}

	const session = await createSession(ctx.db, user.id, ctx.sessionTtlSeconds);

	return {
		user: await buildAuthUserResponse(ctx.db, user),
		session: {
			rawToken: session.rawToken,
			sessionId: session.sessionId,
		},
	};
}

export async function changePassword(
	ctx: AuthServiceContext,
	userId: string,
	currentSessionId: string,
	currentPassword: string,
	newPassword: string,
): Promise<MessageResponse> {
	validatePasswordPolicy(newPassword);

	const credentials = await findCredentialsByUserId(ctx.db, userId);
	if (!credentials) {
		throw new UnauthorizedError();
	}

	const valid = await verifyPassword(currentPassword, {
		passwordHash: credentials.password_hash,
		passwordAlgorithm: credentials.password_algorithm,
	});
	if (!valid) {
		throw new ForbiddenError("Current password is incorrect");
	}

	const next = await hashPassword(newPassword);
	const changedAt = nowIso();

	await ctx.db.batch([
		updateCredentialsStatement(ctx.db, {
			userId,
			passwordHash: next.passwordHash,
			passwordAlgorithm: next.passwordAlgorithm,
			changedAt,
		}),
		revokeAllSessionsForUserStatement(ctx.db, userId, changedAt, currentSessionId),
	]);

	return { message: "Password changed successfully" };
}

export async function forgotPassword(
	ctx: AuthServiceContext,
	emailInput: string,
): Promise<MessageResponse> {
	const email = normalizeEmail(emailInput);
	await enforceRateLimit(
		{ db: ctx.db },
		"forgot-password",
		`${ctx.clientIp}:${email}`,
		RATE_LIMITS.forgotPassword,
	);

	const generic: MessageResponse = {
		message: "If that email is registered, a reset link has been sent.",
	};

	const user = await findUserByEmail(ctx.db, email);
	if (!user || user.status !== "active") {
		return generic;
	}

	const rawToken = generateToken();
	const tokenHash = await sha256Hex(rawToken);
	const now = nowIso();

	await ctx.db.batch([
		consumeOpenPasswordResetTokensStatement(ctx.db, user.id, now),
		insertPasswordResetTokenStatement(ctx.db, {
			id: crypto.randomUUID(),
			userId: user.id,
			tokenHash,
			expiresAt: addSecondsIso(PASSWORD_RESET_TTL_SECONDS),
		}),
	]);

	await sendPasswordResetEmail(ctx.emailProvider, user.email, rawToken);
	return generic;
}

export async function resetPassword(
	ctx: AuthServiceContext,
	token: string,
	newPassword: string,
): Promise<MessageResponse> {
	await enforceRateLimit(
		{ db: ctx.db },
		"reset-password",
		`${ctx.clientIp}:${token.slice(0, 8)}`,
		RATE_LIMITS.resetPassword,
	);

	validatePasswordPolicy(newPassword);

	const tokenHash = await sha256Hex(token);
	const row = await findPasswordResetByHash(ctx.db, tokenHash);
	if (!row || row.used_at || row.expires_at <= nowIso()) {
		throw new ValidationAppError("Invalid or expired reset token");
	}

	const next = await hashPassword(newPassword);
	const usedAt = nowIso();

	const batch = await ctx.db.batch([
		markPasswordResetUsedStatement(ctx.db, row.id, usedAt),
		updateCredentialsStatement(ctx.db, {
			userId: row.user_id,
			passwordHash: next.passwordHash,
			passwordAlgorithm: next.passwordAlgorithm,
			changedAt: usedAt,
		}),
		revokeAllSessionsForUserStatement(ctx.db, row.user_id, usedAt),
	]);

	const consume = batch[0];
	if (!consume.success || (consume.meta.changes ?? 0) === 0) {
		throw new ValidationAppError("Invalid or expired reset token");
	}

	return { message: "Password reset successfully" };
}
