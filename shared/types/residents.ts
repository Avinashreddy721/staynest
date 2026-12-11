import type { PaymentResponse } from "./payments.ts";
import type { StayResponse } from "./stays.ts";

export type ApplicationStatus = "pending" | "approved" | "rejected" | "withdrawn";

/** Details an applicant provides so the hostel can review and place them. */
export type ApplicationDetails = {
	phone: string | null;
	/** YYYY-MM-DD */
	desiredMoveInDate: string | null;
	/** People sharing a room the applicant prefers (1 = single room). */
	preferredSharing: number | null;
	occupation: string | null;
	emergencyContactName: string | null;
	emergencyContactPhone: string | null;
	notes: string | null;
};

export type ResidentApplicationResponse = ApplicationDetails & {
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
export type MyApplicationResponse = ApplicationDetails & {
	id: string;
	organizationId: string;
	organizationName: string;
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
	/** Planned stay created when a bed was chosen at approval. */
	stay: StayResponse | null;
	/** Deposit and first-month rent charges created for that stay. */
	charges: PaymentResponse[];
	/** Set when the approval succeeded but the bed could not be reserved. */
	reservationWarning: string | null;
};

export type RejectApplicationResponse = {
	message: string;
	application: ResidentApplicationResponse;
};

export type WithdrawApplicationResponse = {
	message: string;
	application: MyApplicationResponse;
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
