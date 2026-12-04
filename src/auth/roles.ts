import type { MembershipSummary } from "../../shared/types/auth.ts";

export type Role = MembershipSummary["role"];

export function isStaffishRole(role: Role | null | undefined): boolean {
	return role === "owner" || role === "admin" || role === "staff";
}

export function isManagerRole(role: Role | null | undefined): boolean {
	return role === "owner" || role === "admin";
}

export function activeMemberships(memberships: readonly MembershipSummary[]): MembershipSummary[] {
	return memberships.filter((membership) => membership.status === "active");
}

/**
 * Picks the membership the app should operate on. A preferred organization wins
 * when valid. Otherwise staffish memberships beat resident ones, then list order.
 */
export function pickActiveMembership(
	memberships: readonly MembershipSummary[],
	preferredOrganizationId?: string | null,
): MembershipSummary | null {
	const active = activeMemberships(memberships);
	if (preferredOrganizationId) {
		const preferred = active.find((m) => m.organizationId === preferredOrganizationId);
		if (preferred) {
			return preferred;
		}
	}
	return active.find((m) => isStaffishRole(m.role)) ?? active[0] ?? null;
}

/** Where a signed-in user lands by default. */
export function homePathFor(memberships: readonly MembershipSummary[]): string {
	const membership = pickActiveMembership(memberships);
	if (!membership) {
		return "/applicant";
	}
	return isStaffishRole(membership.role) ? "/admin" : "/resident";
}
