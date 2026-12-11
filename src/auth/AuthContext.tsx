import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AuthUserResponse } from "../../shared/types/auth.ts";
import { ApiError, setUnauthorizedHandler } from "../lib/api.ts";
import {
	authApi,
	saasApi,
	type RegisterInput,
	type SignupOrganizationInput,
} from "../lib/services.ts";
import { AuthContext, type AuthContextValue } from "./auth-context.ts";
import { activeMemberships, isManagerRole, isStaffishRole, pickActiveMembership } from "./roles.ts";

export function AuthProvider({ children }: { children: ReactNode }) {
	const [status, setStatus] = useState<"loading" | "ready">("loading");
	const [user, setUser] = useState<AuthUserResponse | null>(null);
	// Held in memory only. The session itself lives in an HttpOnly cookie.
	const [preferredOrganizationId, setPreferredOrganizationId] = useState<string | null>(null);

	const refresh = useCallback(async () => {
		try {
			const next = await authApi.me();
			setUser(next);
			return next;
		} catch (error) {
			if (error instanceof ApiError && error.status === 401) {
				setUser(null);
				return null;
			}
			throw error;
		}
	}, []);

	useEffect(() => {
		let ignore = false;
		authApi
			.me()
			.then((next) => {
				if (!ignore) {
					setUser(next);
				}
			})
			.catch(() => {
				if (!ignore) {
					setUser(null);
				}
			})
			.finally(() => {
				if (!ignore) {
					setStatus("ready");
				}
			});
		return () => {
			ignore = true;
		};
	}, []);

	useEffect(() => {
		setUnauthorizedHandler(() => setUser(null));
		return () => setUnauthorizedHandler(null);
	}, []);

	const login = useCallback(async (email: string, password: string) => {
		const result = await authApi.login(email, password);
		setUser(result.user);
		setPreferredOrganizationId(null);
		return result.user;
	}, []);

	const logout = useCallback(async () => {
		try {
			await authApi.logout();
		} finally {
			setUser(null);
			setPreferredOrganizationId(null);
		}
	}, []);

	const register = useCallback(async (input: RegisterInput) => {
		const result = await authApi.register(input);
		return result.user;
	}, []);

	const signupOrganization = useCallback(async (input: SignupOrganizationInput) => {
		const result = await saasApi.signupOrganization(input);
		setUser(result.user);
		setPreferredOrganizationId(result.organization.id);
		return result.user;
	}, []);

	const value = useMemo<AuthContextValue>(() => {
		const memberships = user ? activeMemberships(user.memberships) : [];
		const activeMembership = pickActiveMembership(memberships, preferredOrganizationId);
		return {
			status,
			user,
			memberships,
			activeMembership,
			activeOrganizationId: activeMembership?.organizationId ?? null,
			setActiveOrganizationId: setPreferredOrganizationId,
			isStaffish: isStaffishRole(activeMembership?.role),
			isManager: isManagerRole(activeMembership?.role),
			refresh,
			login,
			logout,
			register,
			signupOrganization,
		};
	}, [status, user, preferredOrganizationId, refresh, login, logout, register, signupOrganization]);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
