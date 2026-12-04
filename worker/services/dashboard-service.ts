import { intToBool } from "../lib/sql.ts";
import type {
	AdminDashboardResponse,
	ResidentDashboardResponse,
} from "../../shared/types/dashboard.ts";
import { getAdminDashboardCounts } from "../repositories/dashboard-repository.ts";
import { findProperty } from "../repositories/property-repository.ts";
import { listApplicationsForUser } from "../repositories/resident-application-repository.ts";
import { findResidentProfileByUser } from "../repositories/resident-repository.ts";
import {
	findActiveStayForResident,
	findNextPlannedStayForResident,
} from "../repositories/stay-repository.ts";
import { assertCanViewResidents, type ActiveMembership } from "./authorization-service.ts";
import { toResidentProfileResponse } from "./resident-service.ts";
import { toStayResponse } from "./stay-service.ts";

/** owner/admin/staff. */
export async function getAdminDashboard(
	db: D1Database,
	membership: ActiveMembership,
): Promise<AdminDashboardResponse> {
	assertCanViewResidents(membership);
	const counts = await getAdminDashboardCounts(db, membership.organizationId);

	const assignableBeds = counts.beds_total - counts.beds_out_of_service;
	const occupancyPercent =
		assignableBeds > 0 ? Math.round((counts.beds_occupied / assignableBeds) * 1000) / 10 : 0;

	return {
		organizationId: membership.organizationId,
		properties: { total: counts.properties_total, active: counts.properties_active },
		rooms: { total: counts.rooms_total },
		beds: {
			total: counts.beds_total,
			available: counts.beds_available,
			occupied: counts.beds_occupied,
			reserved: counts.beds_reserved,
			outOfService: counts.beds_out_of_service,
			occupancyPercent,
		},
		residents: { total: counts.residents_total },
		applications: { pending: counts.applications_pending },
		stays: { active: counts.stays_active, planned: counts.stays_planned },
	};
}

/**
 * The caller's own data only. Any active member may call it; non-residents
 * simply have no profile or stays and receive nulls.
 */
export async function getResidentDashboard(
	db: D1Database,
	membership: ActiveMembership,
): Promise<ResidentDashboardResponse> {
	const { organizationId, userId } = membership;

	const profile = await findResidentProfileByUser(db, organizationId, userId);
	const applications = await listApplicationsForUser(db, organizationId, userId);
	const latest = applications[0] ?? null;

	const activeStay = profile
		? await findActiveStayForResident(db, organizationId, profile.id)
		: null;
	const nextPlannedStay = profile
		? await findNextPlannedStayForResident(db, organizationId, profile.id)
		: null;
	const property = activeStay ? await findProperty(db, organizationId, activeStay.property_id) : null;

	return {
		organizationId,
		profile: profile ? toResidentProfileResponse(profile) : null,
		latestApplication: latest
			? {
					id: latest.id,
					organizationId: latest.organization_id,
					requestedPropertyId: latest.requested_property_id,
					requestedPropertyName: latest.requested_property_name,
					status: latest.status,
					submittedAt: latest.submitted_at,
					reviewedAt: latest.reviewed_at,
					rejectionReason: latest.rejection_reason,
				}
			: null,
		activeStay: activeStay ? toStayResponse(activeStay) : null,
		nextPlannedStay: nextPlannedStay ? toStayResponse(nextPlannedStay) : null,
		property: property
			? {
					id: property.id,
					name: property.name,
					foodIncluded: intToBool(property.food_included),
					contactPhone: property.contact_phone,
				}
			: null,
	};
}
