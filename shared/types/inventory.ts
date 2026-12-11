export type PropertyStatus = "active" | "inactive";
export type PropertyGender = "men" | "women" | "segregated";
export type RoomStatus = "active" | "maintenance" | "inactive";
export type RoomGender = "men" | "women";
export type BedStatus = "available" | "occupied" | "reserved" | "out_of_service";

export type PropertyResponse = {
	id: string;
	organizationId: string;
	name: string;
	code: string;
	accommodationGender: PropertyGender;
	addressLine: string | null;
	city: string | null;
	region: string | null;
	postalCode: string | null;
	countryCode: string | null;
	status: PropertyStatus;
	foodIncluded: boolean;
	contactPhone: string | null;
	roomCount: number;
	bedCount: number;
	createdAt: string;
	updatedAt: string;
};

export type PropertyListResponse = {
	items: PropertyResponse[];
};

export type RoomResponse = {
	id: string;
	organizationId: string;
	propertyId: string;
	name: string;
	code: string;
	floorLabel: string | null;
	accommodationGender: RoomGender;
	status: RoomStatus;
	/** Monthly rent in minor units (paise); null = not priced yet. */
	monthlyRentMinor: number | null;
	securityDepositMinor: number | null;
	bedCount: number;
	availableBedCount: number;
	createdAt: string;
	updatedAt: string;
};

export type RoomListResponse = {
	items: RoomResponse[];
};

export type BedResponse = {
	id: string;
	organizationId: string;
	roomId: string;
	roomName: string;
	propertyId: string;
	propertyName: string;
	label: string;
	status: BedStatus;
	createdAt: string;
	updatedAt: string;
};

export type BedListResponse = {
	items: BedResponse[];
};
