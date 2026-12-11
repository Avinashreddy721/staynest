import type {
	AuthUserResponse,
	MessageResponse,
} from "../../shared/types/auth.ts";
import type { AdminDashboardResponse, ResidentDashboardResponse } from "../../shared/types/dashboard.ts";
import type {
	BedListResponse,
	BedResponse,
	BedStatus,
	PropertyGender,
	PropertyListResponse,
	PropertyResponse,
	PropertyStatus,
	RoomGender,
	RoomListResponse,
	RoomResponse,
	RoomStatus,
} from "../../shared/types/inventory.ts";
import type {
	OrganizationResponse,
	PublicOrganizationListResponse,
} from "../../shared/types/organization.ts";
import type {
	GenerateRentResponse,
	MyPaymentListResponse,
	PaymentKind,
	PaymentListResponse,
	PaymentMethod,
	PaymentResponse,
	PaymentStatus,
	PaymentSummaryResponse,
} from "../../shared/types/payments.ts";
import type { PlanListResponse, SubscriptionResponse } from "../../shared/types/subscription.ts";
import type {
	ApplicationStatus,
	ApproveApplicationResponse,
	WithdrawApplicationResponse,
	MyApplicationListResponse,
	RejectApplicationResponse,
	ResidentApplicationListResponse,
	ResidentApplicationResponse,
	ResidentProfileListResponse,
	ResidentProfileResponse,
} from "../../shared/types/residents.ts";
import type {
	MyStayListResponse,
	StayListResponse,
	StayResponse,
	StayStatus,
} from "../../shared/types/stays.ts";
import { api } from "./api.ts";

const orgPath = (organizationId: string) => `/api/organizations/${organizationId}`;

/** Details an applicant can give so the hostel can place them well. All optional. */
export type ApplicationDetailsInput = {
	phone?: string | null;
	desiredMoveInDate?: string | null;
	preferredSharing?: number | null;
	occupation?: string | null;
	emergencyContactName?: string | null;
	emergencyContactPhone?: string | null;
	notes?: string | null;
};

export type RegisterInput = ApplicationDetailsInput & {
	fullName: string;
	email: string;
	password: string;
	confirmPassword: string;
	organizationId: string;
	requestedPropertyId?: string | null;
};

export const authApi = {
	me: () => api.get<AuthUserResponse>("/api/auth/me"),
	login: (email: string, password: string) =>
		api.post<{ message: string; user: AuthUserResponse }>("/api/auth/login", { email, password }),
	logout: () => api.post<MessageResponse>("/api/auth/logout"),
	register: (input: RegisterInput) =>
		api.post<{ message: string; user: AuthUserResponse }>("/api/auth/register", input),
	verifyEmail: (token: string) => api.post<MessageResponse>("/api/auth/verify-email", { token }),
	resendVerification: (email: string) =>
		api.post<MessageResponse>("/api/auth/resend-verification", { email }),
	forgotPassword: (email: string) =>
		api.post<MessageResponse>("/api/auth/forgot-password", { email }),
	resetPassword: (token: string, newPassword: string, confirmPassword: string) =>
		api.post<MessageResponse>("/api/auth/reset-password", { token, newPassword, confirmPassword }),
	changePassword: (currentPassword: string, newPassword: string, confirmPassword: string) =>
		api.post<MessageResponse>("/api/auth/change-password", {
			currentPassword,
			newPassword,
			confirmPassword,
		}),
};

export type SignupOrganizationInput = {
	organizationName: string;
	organizationSlug: string;
	fullName: string;
	email: string;
	password: string;
	confirmPassword: string;
};

export const saasApi = {
	plans: () => api.get<PlanListResponse>("/api/plans"),
	signupOrganization: (input: SignupOrganizationInput) =>
		api.post<{
			message: string;
			organization: { id: string; name: string; slug: string };
			user: AuthUserResponse;
		}>("/api/signup/organization", input),
	createOrganization: (organizationName: string, organizationSlug: string) =>
		api.post<{ message: string; organization: { id: string; name: string; slug: string } }>(
			"/api/organizations",
			{ organizationName, organizationSlug },
		),
	subscription: (orgId: string) => api.get<SubscriptionResponse>(`${orgPath(orgId)}/subscription`),
};

export const publicApi = {
	organizations: (limit = 50, offset = 0) =>
		api.get<PublicOrganizationListResponse>("/api/organizations/public", { limit, offset }),
};

export type DevOutboxItem = {
	id: string;
	to: string;
	kind: "email_verification" | "password_reset";
	subject: string;
	token: string;
	createdAt: string;
};

/** Development-only. Returns 404 in production. */
export const devApi = {
	emailOutbox: (email?: string, kind?: DevOutboxItem["kind"]) =>
		api.get<{ items: DevOutboxItem[] }>("/api/dev/email-outbox", {
			...(email ? { email } : {}),
			...(kind ? { kind } : {}),
		}),
};

export type OrganizationUpdate = {
	name?: string;
	contactEmail?: string | null;
	contactPhone?: string | null;
	addressLine?: string | null;
	city?: string | null;
	region?: string | null;
	description?: string | null;
};

export const organizationApi = {
	get: (orgId: string) => api.get<OrganizationResponse>(orgPath(orgId)),
	update: (orgId: string, body: OrganizationUpdate) =>
		api.patch<OrganizationResponse>(orgPath(orgId), body),
	adminDashboard: (orgId: string) =>
		api.get<AdminDashboardResponse>(`${orgPath(orgId)}/dashboard/admin`),
	residentDashboard: (orgId: string) =>
		api.get<ResidentDashboardResponse>(`${orgPath(orgId)}/dashboard/resident`),
};

export type PropertyInput = {
	name?: string;
	code?: string;
	accommodationGender?: PropertyGender;
	addressLine?: string | null;
	city?: string | null;
	region?: string | null;
	postalCode?: string | null;
	countryCode?: string | null;
	status?: PropertyStatus;
	foodIncluded?: boolean;
	contactPhone?: string | null;
};

export type RoomInput = {
	name?: string;
	code?: string;
	floorLabel?: string | null;
	accommodationGender?: RoomGender;
	status?: RoomStatus;
	/** Minor units (paise). Null clears the price. */
	monthlyRentMinor?: number | null;
	securityDepositMinor?: number | null;
};

export type BedInput = {
	label?: string;
	status?: Exclude<BedStatus, "occupied">;
};

export const inventoryApi = {
	listProperties: (orgId: string, status?: PropertyStatus) =>
		api.get<PropertyListResponse>(`${orgPath(orgId)}/properties`, { status }),
	getProperty: (orgId: string, propertyId: string) =>
		api.get<PropertyResponse>(`${orgPath(orgId)}/properties/${propertyId}`),
	createProperty: (orgId: string, body: PropertyInput) =>
		api.post<PropertyResponse>(`${orgPath(orgId)}/properties`, body),
	updateProperty: (orgId: string, propertyId: string, body: PropertyInput) =>
		api.patch<PropertyResponse>(`${orgPath(orgId)}/properties/${propertyId}`, body),
	deleteProperty: (orgId: string, propertyId: string) =>
		api.delete<MessageResponse>(`${orgPath(orgId)}/properties/${propertyId}`),

	listRooms: (orgId: string, propertyId: string) =>
		api.get<RoomListResponse>(`${orgPath(orgId)}/properties/${propertyId}/rooms`),
	createRoom: (orgId: string, propertyId: string, body: RoomInput) =>
		api.post<RoomResponse>(`${orgPath(orgId)}/properties/${propertyId}/rooms`, body),
	updateRoom: (orgId: string, roomId: string, body: RoomInput) =>
		api.patch<RoomResponse>(`${orgPath(orgId)}/rooms/${roomId}`, body),
	deleteRoom: (orgId: string, roomId: string) =>
		api.delete<MessageResponse>(`${orgPath(orgId)}/rooms/${roomId}`),

	listBeds: (orgId: string, roomId: string) =>
		api.get<BedListResponse>(`${orgPath(orgId)}/rooms/${roomId}/beds`),
	searchBeds: (orgId: string, query: { propertyId?: string; status?: BedStatus; limit?: number }) =>
		api.get<BedListResponse>(`${orgPath(orgId)}/beds`, query),
	createBed: (orgId: string, roomId: string, body: BedInput) =>
		api.post<BedResponse>(`${orgPath(orgId)}/rooms/${roomId}/beds`, body),
	updateBed: (orgId: string, bedId: string, body: BedInput) =>
		api.patch<BedResponse>(`${orgPath(orgId)}/beds/${bedId}`, body),
	deleteBed: (orgId: string, bedId: string) =>
		api.delete<MessageResponse>(`${orgPath(orgId)}/beds/${bedId}`),
};

export type ResidentUpdate = {
	phone?: string | null;
	emergencyContactName?: string | null;
	emergencyContactPhone?: string | null;
};

export const residentApi = {
	listApplications: (orgId: string, query: { status?: ApplicationStatus; limit?: number; offset?: number }) =>
		api.get<ResidentApplicationListResponse>(`${orgPath(orgId)}/resident-applications`, query),
	myApplications: (orgId: string) =>
		api.get<MyApplicationListResponse>(`${orgPath(orgId)}/resident-applications/mine`),
	myApplicationsAll: () => api.get<MyApplicationListResponse>("/api/me/applications"),
	submitApplication: (
		orgId: string,
		body: ApplicationDetailsInput & { requestedPropertyId?: string | null },
	) => api.post<WithdrawApplicationResponse>(`${orgPath(orgId)}/resident-applications`, body),
	withdrawApplication: (orgId: string, applicationId: string) =>
		api.post<WithdrawApplicationResponse>(
			`${orgPath(orgId)}/resident-applications/${applicationId}/withdraw`,
		),
	approveApplication: (
		orgId: string,
		applicationId: string,
		body?: { bedId?: string | null; startDate?: string | null },
	) =>
		api.post<ApproveApplicationResponse>(
			`${orgPath(orgId)}/resident-applications/${applicationId}/approve`,
			body,
		),
	rejectApplication: (orgId: string, applicationId: string, reason: string | null) =>
		api.post<RejectApplicationResponse>(
			`${orgPath(orgId)}/resident-applications/${applicationId}/reject`,
			reason ? { reason } : undefined,
		),

	list: (orgId: string, query: { q?: string; limit?: number; offset?: number }) =>
		api.get<ResidentProfileListResponse>(`${orgPath(orgId)}/residents`, query),
	get: (orgId: string, residentId: string) =>
		api.get<ResidentProfileResponse>(`${orgPath(orgId)}/residents/${residentId}`),
	update: (orgId: string, residentId: string, body: ResidentUpdate) =>
		api.patch<ResidentProfileResponse>(`${orgPath(orgId)}/residents/${residentId}`, body),
	me: (orgId: string) => api.get<ResidentProfileResponse>(`${orgPath(orgId)}/residents/me`),
	updateMe: (orgId: string, body: ResidentUpdate) =>
		api.patch<ResidentProfileResponse>(`${orgPath(orgId)}/residents/me`, body),
};

export const stayApi = {
	list: (
		orgId: string,
		query: { status?: StayStatus; propertyId?: string; residentProfileId?: string; limit?: number; offset?: number },
	) => api.get<StayListResponse>(`${orgPath(orgId)}/stays`, query),
	mine: (orgId: string) => api.get<MyStayListResponse>(`${orgPath(orgId)}/stays/mine`),
	create: (
		orgId: string,
		body: { residentProfileId: string; bedId: string; startDate: string; status?: "planned" | "active" },
	) => api.post<StayResponse>(`${orgPath(orgId)}/stays`, body),
	activate: (orgId: string, stayId: string) =>
		api.post<StayResponse>(`${orgPath(orgId)}/stays/${stayId}/activate`),
	complete: (orgId: string, stayId: string, endDate?: string) =>
		api.post<StayResponse>(
			`${orgPath(orgId)}/stays/${stayId}/complete`,
			endDate ? { endDate } : undefined,
		),
	cancel: (orgId: string, stayId: string) =>
		api.post<StayResponse>(`${orgPath(orgId)}/stays/${stayId}/cancel`),
};

export type PaymentQuery = {
	status?: PaymentStatus;
	kind?: PaymentKind;
	residentProfileId?: string;
	propertyId?: string;
	overdue?: boolean;
	limit?: number;
	offset?: number;
};

export const paymentApi = {
	list: (orgId: string, query: PaymentQuery) =>
		api.get<PaymentListResponse>(`${orgPath(orgId)}/payments`, {
			...query,
			overdue: query.overdue ? "true" : undefined,
		}),
	summary: (orgId: string) => api.get<PaymentSummaryResponse>(`${orgPath(orgId)}/payments/summary`),
	mine: (orgId: string) => api.get<MyPaymentListResponse>(`${orgPath(orgId)}/payments/mine`),
	create: (
		orgId: string,
		body: {
			residentProfileId: string;
			kind: PaymentKind;
			amountMinor: number;
			description?: string | null;
			dueDate?: string | null;
			period?: string | null;
		},
	) => api.post<PaymentResponse>(`${orgPath(orgId)}/payments`, body),
	generateRent: (
		orgId: string,
		body: { period: string; dueDate?: string; propertyId?: string | null },
	) => api.post<GenerateRentResponse>(`${orgPath(orgId)}/payments/generate-rent`, body),
	record: (
		orgId: string,
		paymentId: string,
		body: { method: PaymentMethod; reference?: string | null },
	) => api.post<PaymentResponse>(`${orgPath(orgId)}/payments/${paymentId}/record`, body),
	submit: (orgId: string, paymentId: string, body: { method: PaymentMethod; reference: string }) =>
		api.post<PaymentResponse>(`${orgPath(orgId)}/payments/${paymentId}/submit`, body),
	reject: (orgId: string, paymentId: string, note: string | null) =>
		api.post<PaymentResponse>(
			`${orgPath(orgId)}/payments/${paymentId}/reject`,
			note ? { note } : undefined,
		),
	void: (orgId: string, paymentId: string, reason: string) =>
		api.post<PaymentResponse>(`${orgPath(orgId)}/payments/${paymentId}/void`, { reason }),
};

export type { ResidentApplicationResponse };
