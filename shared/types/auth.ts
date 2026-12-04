export type MembershipSummary = {
	organizationId: string;
	organizationName: string;
	organizationSlug: string;
	role: "owner" | "admin" | "staff" | "resident";
	status: "active" | "suspended";
};

export type AuthUserResponse = {
	id: string;
	email: string;
	fullName: string;
	emailVerified: boolean;
	status: "active" | "disabled";
	memberships: MembershipSummary[];
};

export type MessageResponse = {
	message: string;
};
