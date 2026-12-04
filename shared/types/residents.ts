export type ApplicationStatus = "pending" | "approved" | "rejected" | "withdrawn";

export type ResidentApplicationResponse = {
	id: string;
	organizationId: string;
	userId: string;
	applicantName: string;
	applicantEmail: string;
	applicantPhone: string | null;
	applicantEmailVerified: boolean;
	requestedPropertyId: string | null;
	requestedPropertyName: string | null;
	status: ApplicationStatus;
	submittedAt: string;
	reviewedByUserId: string | null;
	reviewedByName: string | null;
	reviewedAt: string | null;
	rejectionReason: string | null;
};

export type ResidentApplicationListResponse = {
	items: ResidentApplicationResponse[];
	limit: number;
	offset: number;
};

/** Applicant-facing view; omits reviewer identity. */
export type MyApplicationResponse = {
	id: string;
	organizationId: string;
	requestedPropertyId: string | null;
	requestedPropertyName: string | null;
	status: ApplicationStatus;
	submittedAt: string;
	reviewedAt: string | null;
	rejectionReason: string | null;
};

export type MyApplicationListResponse = {
	items: MyApplicationResponse[];
};

export type ApproveApplicationResponse = {
	message: string;
	application: ResidentApplicationResponse;
	residentProfileId: string;
};

export type RejectApplicationResponse = {
	message: string;
	application: ResidentApplicationResponse;
};

export type ResidentActiveStaySummary = {
	stayId: string;
	startDate: string;
	propertyId: string;
	propertyName: string;
	roomId: string;
	roomName: string;
	bedId: string;
	bedLabel: string;
};

export type ResidentProfileResponse = {
	id: string;
	organizationId: string;
	userId: string;
	fullName: string;
	email: string;
	phone: string | null;
	emergencyContactName: string | null;
	emergencyContactPhone: string | null;
	membershipStatus: "active" | "suspended";
	activeStay: ResidentActiveStaySummary | null;
	createdAt: string;
	updatedAt: string;
};

export type ResidentProfileListResponse = {
	items: ResidentProfileResponse[];
	limit: number;
	offset: number;
};
