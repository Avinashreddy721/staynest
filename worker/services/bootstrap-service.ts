import { nowIso, timingSafeEqualString } from "../lib/crypto.ts";
import { ConflictError, ForbiddenError, NotFoundError } from "../lib/errors.ts";
import { changesOf, isForeignKeyViolation, isUniqueViolation } from "../lib/sql.ts";
import type { FirstOwnerResponse } from "../../shared/types/bootstrap.ts";
import { insertCredentialsStatement } from "../repositories/credential-repository.ts";
import { insertMembershipStatement } from "../repositories/membership-repository.ts";
import {
	countOrganizations,
	insertOrganizationIfNoneExistStatement,
} from "../repositories/organization-repository.ts";
import { insertSubscriptionStatement } from "../repositories/subscription-repository.ts";
import { insertVerifiedUserForOrganizationStatement } from "../repositories/user-repository.ts";
import { hashPassword } from "./password-service.ts";

export type BootstrapContext = {
	db: D1Database;
	/** env.BOOTSTRAP_SECRET. When unset or blank the endpoint behaves as if it does not exist. */
	bootstrapSecret: string | undefined;
};

export type CreateFirstOwnerInput = {
	secret: string;
	orgName: string;
	orgSlug: string;
	fullName: string;
	email: string;
	password: string;
};

/**
 * One-time bootstrap: creates the first organization, its owner user (email
 * pre-verified), password credentials, and an owner membership.
 *
 * Guards, in order:
 *  1. BOOTSTRAP_SECRET must be configured (otherwise 404).
 *  2. The supplied secret must match (constant-time compare, otherwise 403).
 *  3. organizations must be empty (otherwise 409).
 *  4. The organization insert is itself `WHERE NOT EXISTS (SELECT 1 FROM
 *     organizations)` and every later statement depends on that organization
 *     existing, so two concurrent bootstraps cannot both succeed.
 *
 * No auth rate-limit bucket exists for bootstrap (auth_rate_limits restricts
 * bucket names); rely on a high-entropy secret and remove it after first use.
 */
export async function createFirstOwner(
	ctx: BootstrapContext,
	input: CreateFirstOwnerInput,
): Promise<FirstOwnerResponse> {
	const configured = ctx.bootstrapSecret?.trim();
	if (!configured) {
		throw new NotFoundError();
	}

	const secretMatches = await timingSafeEqualString(input.secret, configured);
	if (!secretMatches) {
		throw new ForbiddenError("Invalid bootstrap secret");
	}

	if ((await countOrganizations(ctx.db)) > 0) {
		throw new ConflictError("Bootstrap has already been completed");
	}

	const email = input.email.trim().toLowerCase();
	const fullName = input.fullName.trim();
	const organizationName = input.orgName.trim();
	const organizationSlug = input.orgSlug.trim().toLowerCase();

	// Hashing validates the password policy and uses the same PBKDF2 settings as registration.
	const password = await hashPassword(input.password);

	const organizationId = crypto.randomUUID();
	const userId = crypto.randomUUID();
	const membershipId = crypto.randomUUID();
	const verifiedAt = nowIso();

	let results: D1Result[];
	try {
		results = await ctx.db.batch([
			insertOrganizationIfNoneExistStatement(ctx.db, {
				id: organizationId,
				name: organizationName,
				slug: organizationSlug,
			}),
			insertVerifiedUserForOrganizationStatement(ctx.db, {
				id: userId,
				email,
				fullName,
				verifiedAt,
				organizationId,
			}),
			insertCredentialsStatement(ctx.db, {
				userId,
				passwordHash: password.passwordHash,
				passwordAlgorithm: password.passwordAlgorithm,
			}),
			insertMembershipStatement(ctx.db, {
				id: membershipId,
				organizationId,
				userId,
				role: "owner",
			}),
			// The operator's own organization is not metered.
			insertSubscriptionStatement(ctx.db, {
				organizationId,
				planId: "scale",
				status: "active",
				trialEndsAt: null,
				currentPeriodStart: verifiedAt,
				currentPeriodEnd: null,
			}),
		]);
	} catch (error) {
		// A concurrent bootstrap won: our guarded inserts no-oped and the
		// credentials/membership inserts then failed their foreign keys.
		if (
			(isForeignKeyViolation(error) || isUniqueViolation(error)) &&
			(await countOrganizations(ctx.db)) > 0
		) {
			throw new ConflictError("Bootstrap has already been completed");
		}
		if (isUniqueViolation(error)) {
			// Batch rolled back: an existing user already owns this email.
			throw new ConflictError("Unable to create the first owner with these details");
		}
		throw error;
	}

	if (changesOf(results[0]) === 0) {
		throw new ConflictError("Bootstrap has already been completed");
	}

	return {
		message: "First owner created. Log in with the new account.",
		organization: { id: organizationId, name: organizationName, slug: organizationSlug },
		user: { id: userId, email, fullName },
	};
}
