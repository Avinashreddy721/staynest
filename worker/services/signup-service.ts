import { RATE_LIMITS } from "../config/auth.ts";
import { addSecondsIso } from "../lib/crypto.ts";
import { ConflictError, ServiceUnavailableError } from "../lib/errors.ts";
import { isUniqueViolation } from "../lib/sql.ts";
import type { AuthUserResponse } from "../../shared/types/auth.ts";
import { insertCredentialsStatement } from "../repositories/credential-repository.ts";
import { insertMembershipStatement } from "../repositories/membership-repository.ts";
import {
	insertOrganizationStatement,
	organizationSlugExists,
} from "../repositories/organization-repository.ts";
import {
	findPlan,
	insertSubscriptionStatement,
} from "../repositories/subscription-repository.ts";
import {
	findUserByEmail,
	findUserById,
	insertUserStatement,
} from "../repositories/user-repository.ts";
import {
	buildAuthUserResponse,
	issueVerificationToken,
	normalizeEmail,
	type AuthServiceContext,
} from "./auth-service.ts";
import { hashPassword } from "./password-service.ts";
import { enforceRateLimit } from "./rate-limit-service.ts";
import { createSession } from "./session-service.ts";

const DEFAULT_TRIAL_DAYS = 14;

export type SignupOrganizationInput = {
	organizationName: string;
	organizationSlug: string;
	fullName: string;
	email: string;
	password: string;
};

export type SignupOrganizationResult = {
	message: string;
	organization: { id: string; name: string; slug: string };
	user: AuthUserResponse;
	session: { rawToken: string; sessionId: string };
};

/** Statements that create an organization, its owner membership, and a trial subscription. */
async function organizationStatements(
	ctx: AuthServiceContext,
	input: { organizationId: string; name: string; slug: string; ownerUserId: string },
): Promise<D1PreparedStatement[]> {
	const trial = await findPlan(ctx.db, "trial");
	const trialDays = trial && trial.trial_days > 0 ? trial.trial_days : DEFAULT_TRIAL_DAYS;
	return [
		insertOrganizationStatement(ctx.db, {
			id: input.organizationId,
			name: input.name,
			slug: input.slug,
		}),
		insertMembershipStatement(ctx.db, {
			id: crypto.randomUUID(),
			organizationId: input.organizationId,
			userId: input.ownerUserId,
			role: "owner",
		}),
		insertSubscriptionStatement(ctx.db, {
			organizationId: input.organizationId,
			planId: trial ? trial.id : "trial",
			status: "trialing",
			trialEndsAt: addSecondsIso(trialDays * 24 * 60 * 60),
			currentPeriodStart: null,
			currentPeriodEnd: null,
		}),
	];
}

async function assertSlugFree(ctx: AuthServiceContext, slug: string): Promise<void> {
	if (await organizationSlugExists(ctx.db, slug)) {
		throw new ConflictError("That hostel URL name is already taken. Try another.");
	}
}

function mapUnique(error: unknown): never {
	if (isUniqueViolation(error)) {
		throw new ConflictError("Unable to complete signup. Check the email and URL name and try again.");
	}
	throw error;
}

/**
 * Self-serve onboarding for a hostel business. One batch creates the user,
 * credentials, organization, owner membership, and a trial subscription, then
 * signs the owner in. The owner can add as many hostels (properties) as their
 * plan allows.
 */
export async function signupOrganization(
	ctx: AuthServiceContext,
	input: SignupOrganizationInput,
): Promise<SignupOrganizationResult> {
	const email = normalizeEmail(input.email);
	await enforceRateLimit({ db: ctx.db }, "register", `${ctx.clientIp}:${email}`, RATE_LIMITS.register);

	// Hashing validates the password policy.
	const password = await hashPassword(input.password);

	if (await findUserByEmail(ctx.db, email)) {
		throw new ConflictError(
			"An account with this email already exists. Sign in and create your organization from there.",
		);
	}
	const slug = input.organizationSlug.trim().toLowerCase();
	await assertSlugFree(ctx, slug);

	const userId = crypto.randomUUID();
	const organizationId = crypto.randomUUID();
	const name = input.organizationName.trim();

	try {
		await ctx.db.batch([
			insertUserStatement(ctx.db, { id: userId, email, fullName: input.fullName.trim() }),
			insertCredentialsStatement(ctx.db, {
				userId,
				passwordHash: password.passwordHash,
				passwordAlgorithm: password.passwordAlgorithm,
			}),
			...(await organizationStatements(ctx, { organizationId, name, slug, ownerUserId: userId })),
		]);
	} catch (error) {
		mapUnique(error);
	}

	let message = "Your hostel workspace is ready. Check your email to verify your account.";
	try {
		await issueVerificationToken(ctx, userId, email);
	} catch (error) {
		if (!(error instanceof ServiceUnavailableError)) {
			throw error;
		}
		message = "Your hostel workspace is ready. Email verification is temporarily unavailable.";
	}

	const user = await findUserById(ctx.db, userId);
	if (!user) {
		throw new Error("signed-up user missing");
	}
	const session = await createSession(ctx.db, userId, ctx.sessionTtlSeconds);

	return {
		message,
		organization: { id: organizationId, name, slug },
		user: await buildAuthUserResponse(ctx.db, user),
		session: { rawToken: session.rawToken, sessionId: session.sessionId },
	};
}

/** A signed-in user starts another organization (a second hostel business) on a fresh trial. */
export async function createOrganizationForUser(
	ctx: AuthServiceContext,
	userId: string,
	input: { organizationName: string; organizationSlug: string },
): Promise<{ message: string; organization: { id: string; name: string; slug: string } }> {
	await enforceRateLimit({ db: ctx.db }, "register", `${ctx.clientIp}:${userId}`, RATE_LIMITS.register);

	const slug = input.organizationSlug.trim().toLowerCase();
	await assertSlugFree(ctx, slug);

	const organizationId = crypto.randomUUID();
	const name = input.organizationName.trim();
	try {
		await ctx.db.batch(
			await organizationStatements(ctx, { organizationId, name, slug, ownerUserId: userId }),
		);
	} catch (error) {
		mapUnique(error);
	}

	return {
		message: "Organization created. Your trial has started.",
		organization: { id: organizationId, name, slug },
	};
}
