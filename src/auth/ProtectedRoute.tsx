import { Navigate, Outlet, useLocation } from "react-router";
import { FullPageSpinner } from "../components/ui/index.tsx";
import { homePathFor } from "./roles.ts";
import { useAuth } from "./useAuth.ts";

/** Requires a signed-in user. Anonymous visitors go to /login and return afterwards. */
export function RequireAuth() {
	const { status, user } = useAuth();
	const location = useLocation();

	if (status === "loading") {
		return <FullPageSpinner label="Checking your session" />;
	}
	if (!user) {
		return <Navigate replace state={{ from: location.pathname + location.search }} to="/login" />;
	}
	return <Outlet />;
}

type RequireRoleProps = {
	/** "staff" = owner | admin | staff, "manager" = owner | admin, "resident" = resident membership. */
	allow: "staff" | "manager" | "resident";
};

/** Requires an active membership with an allowed role in the active organization. */
export function RequireRole({ allow }: RequireRoleProps) {
	const { status, user, activeMembership, isStaffish, isManager, memberships } = useAuth();

	if (status === "loading") {
		return <FullPageSpinner label="Checking your access" />;
	}
	if (!user) {
		return <Navigate replace to="/login" />;
	}
	if (!activeMembership) {
		return <Navigate replace to="/applicant" />;
	}

	const permitted =
		allow === "staff" ? isStaffish : allow === "manager" ? isManager : !isStaffish;

	if (!permitted) {
		// Managers-only pages fall back to the admin home; otherwise use the role's home.
		return <Navigate replace to={allow === "manager" ? "/admin" : homePathFor(memberships)} />;
	}
	return <Outlet />;
}

/** Sends visitors who are already signed in away from login/register. */
export function RedirectIfAuthenticated() {
	const { status, user, memberships } = useAuth();
	if (status === "loading") {
		return <FullPageSpinner label="Loading" />;
	}
	if (user) {
		return <Navigate replace to={homePathFor(memberships)} />;
	}
	return <Outlet />;
}

/** `/app`: picks the right home for the signed-in user. */
export function AppHomeRedirect() {
	const { memberships } = useAuth();
	return <Navigate replace to={homePathFor(memberships)} />;
}
