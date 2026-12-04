import { useContext } from "react";
import { AuthContext, type AuthContextValue } from "./auth-context.ts";

export function useAuth(): AuthContextValue {
	const value = useContext(AuthContext);
	if (!value) {
		throw new Error("useAuth must be used inside <AuthProvider>");
	}
	return value;
}

/** For organization-scoped pages that are only rendered behind a role guard. */
export function useOrganizationId(): string {
	const { activeOrganizationId } = useAuth();
	if (!activeOrganizationId) {
		throw new Error("No active organization");
	}
	return activeOrganizationId;
}
