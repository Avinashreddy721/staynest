export type StayStatus = "planned" | "active" | "completed" | "cancelled";

export type StayResponse = {
	id: string;
	organizationId: string;
	residentProfileId: string;
	residentUserId: string;
	residentName: string;
	residentEmail: string;
	propertyId: string;
	propertyName: string;
	roomId: string;
	roomName: string;
	bedId: string;
	bedLabel: string;
	/** YYYY-MM-DD */
	startDate: string;
	/** YYYY-MM-DD, set when completed */
	endDate: string | null;
	status: StayStatus;
	createdAt: string;
	updatedAt: string;
};

export type StayListResponse = {
	items: StayResponse[];
	limit: number;
	offset: number;
};

export type MyStayListResponse = {
	items: StayResponse[];
};
