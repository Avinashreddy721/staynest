export type PaymentKind = "booking" | "security_deposit" | "rent" | "other";
export type PaymentStatus = "pending" | "submitted" | "paid" | "void";
export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "card" | "online";

export type PaymentResponse = {
	id: string;
	organizationId: string;
	residentProfileId: string;
	residentUserId: string;
	residentName: string;
	residentEmail: string;
	propertyId: string | null;
	propertyName: string | null;
	stayId: string | null;
	kind: PaymentKind;
	description: string | null;
	/** Minor currency units (paise for INR). */
	amountMinor: number;
	currency: string;
	dueDate: string | null;
	/** Billing month for rent, YYYY-MM. */
	period: string | null;
	status: PaymentStatus;
	/** Pending and past its due date. */
	overdue: boolean;
	method: PaymentMethod | null;
	reference: string | null;
	submittedAt: string | null;
	paidAt: string | null;
	recordedByName: string | null;
	reviewNote: string | null;
	voidReason: string | null;
	createdAt: string;
	updatedAt: string;
};

export type PaymentListResponse = {
	items: PaymentResponse[];
	limit: number;
	offset: number;
};

export type MyPaymentListResponse = {
	items: PaymentResponse[];
};

export type PaymentSummaryResponse = {
	currency: string;
	pendingCount: number;
	pendingMinor: number;
	submittedCount: number;
	submittedMinor: number;
	overdueCount: number;
	overdueMinor: number;
	collectedThisMonthMinor: number;
};

export type GenerateRentResponse = {
	message: string;
	period: string;
	created: number;
	skipped: number;
};
