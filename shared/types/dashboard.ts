import type { MyApplicationResponse, ResidentProfileResponse } from "./residents.ts";
import type { StayResponse } from "./stays.ts";

export type AdminDashboardResponse = {
	organizationId: string;
	properties: { total: number; active: number };
	rooms: { total: number };
	beds: {
		total: number;
		available: number;
		occupied: number;
		reserved: number;
		outOfService: number;
		/** Occupied beds as a percentage of assignable beds (excludes out_of_service); 0 when none. */
		occupancyPercent: number;
	};
	residents: { total: number };
	applications: { pending: number };
	stays: { active: number; planned: number };
};

export type ResidentDashboardResponse = {
	organizationId: string;
	profile: ResidentProfileResponse | null;
	latestApplication: MyApplicationResponse | null;
	activeStay: StayResponse | null;
	nextPlannedStay: StayResponse | null;
	/** Property info for the active stay (food/contact), when a stay is active. */
	property: {
		id: string;
		name: string;
		foodIncluded: boolean;
		contactPhone: string | null;
	} | null;
};
