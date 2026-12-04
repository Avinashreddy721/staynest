import { createContext } from "react";
import type { AuthUserResponse, MembershipSummary } from "../../shared/types/auth.ts";
import type { RegisterInput } from "../lib/services.ts";

export type AuthContextValue = {
	status: "loading" | "ready";
	user: AuthUserResponse | null;
	/** Active memberships only. */
	memberships: MembershipSummary[];
	activeMembership: MembershipSummary | null;
	activeOrganizationId: string | null;
	setActiveOrganizationId: (organizationId: string) => void;
	isStaffish: boolean;
	/** owner or admin: may review applications and edit organization settings. */
	isManager: boolean;
	refresh: () => Promise<AuthUserResponse | null>;
	login: (email: string, password: string) => Promise<AuthUserResponse>;
	logout: () => Promise<void>;
	register: (input: RegisterInput) => Promise<AuthUserResponse>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);
