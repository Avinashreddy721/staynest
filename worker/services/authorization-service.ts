import { ForbiddenError, UnauthorizedError } from "../lib/errors.ts";
import { findMembershipByOrganizationAndUser } from "../repositories/membership-repository.ts";
import type { UserRow } from "../repositories/user-repository.ts";

/**
 * Staff permission policy (tenant = organization; every check uses the
 * organizationId from the URL and a membership row read from D1, never client
 * claims):
 *
 * - owner / admin: manage organization settings; approve/reject resident
 *   applications; full property, room, bed, and stay management.
 * - staff: list/view resident applications (no approve/reject); manage
 *   properties, rooms, and beds; create, activate, complete, and cancel stays;
 *   view and edit resident profiles.
 * - resident: only their own profile, their own application status, and their
 *   own stays/dashboard.
 *
 * Applicants who are not yet approved have no membership. They may only read
 * their own application status (see resident-application-service).
 */

export type OrganizationRole = "owner" | "admin" | "staff" | "resident";

export type ActiveMembership = {
	membershipId: string;
	organizationId: string;
	userId: string;
	role: OrganizationRole;
};

const ORG_MANAGER_ROLES: readonly OrganizationRole[] = ["owner", "admin"];
const STAFF_ROLES: readonly OrganizationRole[] = ["owner", "admin", "staff"];

export function requireAuthenticatedUser(user: UserRow | null): UserRow {
	if (!user || user.status !== "active") {
		throw new UnauthorizedError();
	}
	return user;
}

/**
 * Loads the caller's membership for the organization from D1. Rejects missing
 * or suspended memberships, suspended organizations, and disabled users.
 * Non-members get 403 (not 404) so the response does not depend on whether a
 * guessed organization id exists beyond what the public listing reveals.
 */
export async function requireActiveMembership(
	db: D1Database,
	userId: string,
	organizationId: string,
): Promise<ActiveMembership> {
	const row = await findMembershipByOrganizationAndUser(db, organizationId, userId);
	if (!row || row.status !== "active" || row.user_status !== "active") {
		throw new ForbiddenError("You do not have access to this organization");
	}
	if (row.organization_status !== "active") {
		throw new ForbiddenError("Organization is suspended");
	}

	return {
		membershipId: row.id,
		organizationId: row.organization_id,
		userId: row.user_id,
		role: row.role,
	};
}

/** Route-handler convenience: authenticated user + active membership. */
export async function requireOrganizationMembership(
	db: D1Database,
	user: UserRow | null,
	organizationId: string,
): Promise<ActiveMembership> {
	const authenticated = requireAuthenticatedUser(user);
	return requireActiveMembership(db, authenticated.id, organizationId);
}

export function requireRoles(
	membership: ActiveMembership,
	roles: readonly OrganizationRole[],
): void {
	if (!roles.includes(membership.role)) {
		throw new ForbiddenError("You do not have permission to perform this action");
	}
}

/** Organization settings. owner/admin only. */
export function canManageOrg(membership: ActiveMembership): boolean {
	return ORG_MANAGER_ROLES.includes(membership.role);
}

/** Approve/reject resident applications. owner/admin only. */
export function canReviewApplications(membership: ActiveMembership): boolean {
	return ORG_MANAGER_ROLES.includes(membership.role);
}

/** List/view applications. owner/admin/staff. */
export function canViewApplications(membership: ActiveMembership): boolean {
	return STAFF_ROLES.includes(membership.role);
}

/** Properties, rooms, beds. owner/admin/staff. */
export function canManageInventory(membership: ActiveMembership): boolean {
	return STAFF_ROLES.includes(membership.role);
}

/** Create/activate/complete/cancel stays. owner/admin/staff. */
export function canAssignStays(membership: ActiveMembership): boolean {
	return STAFF_ROLES.includes(membership.role);
}

/** List/view/edit resident profiles and admin dashboard. owner/admin/staff. */
export function canViewResidents(membership: ActiveMembership): boolean {
	return STAFF_ROLES.includes(membership.role);
}

/**
 * Payments: owner/admin/staff create charges and record cash/UPI collected at
 * the desk or confirm what a resident submitted. Only owner/admin may void a
 * charge or generate monthly rent in bulk. Residents only touch their own rows.
 */
export function assertCanManagePayments(membership: ActiveMembership): void {
	requireRoles(membership, STAFF_ROLES);
}

export function assertCanVoidPayments(membership: ActiveMembership): void {
	requireRoles(membership, ORG_MANAGER_ROLES);
}

export function assertCanManageOrg(membership: ActiveMembership): void {
	requireRoles(membership, ORG_MANAGER_ROLES);
}

export function assertCanReviewApplications(membership: ActiveMembership): void {
	requireRoles(membership, ORG_MANAGER_ROLES);
}

export function assertCanViewApplications(membership: ActiveMembership): void {
	requireRoles(membership, STAFF_ROLES);
}

export function assertCanManageInventory(membership: ActiveMembership): void {
	requireRoles(membership, STAFF_ROLES);
}

export function assertCanAssignStays(membership: ActiveMembership): void {
	requireRoles(membership, STAFF_ROLES);
}

export function assertCanViewResidents(membership: ActiveMembership): void {
	requireRoles(membership, STAFF_ROLES);
}
