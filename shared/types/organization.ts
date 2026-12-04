export type OrganizationRole = "owner" | "admin" | "staff" | "resident";

export type OrganizationStatus = "active" | "suspended";

export type PublicPropertySummary = {
	id: string;
	name: string;
	code: string;
	accommodationGender: "men" | "women" | "segregated";
	city: string | null;
	foodIncluded: boolean;
};

export type PublicOrganization = {
	id: string;
	name: string;
	slug: string;
	contactEmail: string | null;
	contactPhone: string | null;
	city: string | null;
	region: string | null;
	description: string | null;
	properties: PublicPropertySummary[];
};

export type PublicOrganizationListResponse = {
	items: PublicOrganization[];
	total: number;
	limit: number;
	offset: number;
};

export type OrganizationResponse = {
	id: string;
	name: string;
	slug: string;
	status: OrganizationStatus;
	contactEmail: string | null;
	contactPhone: string | null;
	addressLine: string | null;
	city: string | null;
	region: string | null;
	description: string | null;
	createdAt: string;
	updatedAt: string;
};
