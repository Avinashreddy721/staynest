import {
	approveResidentApplicationRoute,
	getResidentApplicationRoute,
	listMyApplicationsRoute,
	listResidentApplicationsRoute,
	rejectResidentApplicationRoute,
} from "../routes/resident-applications.ts";
import {
	getMyResidentProfileRoute,
	getResidentRoute,
	listResidentsRoute,
	updateMyResidentProfileRoute,
	updateResidentRoute,
} from "../routes/residents.ts";
import {
	activateStayRoute,
	cancelStayRoute,
	completeStayRoute,
	createStayRoute,
	getStayRoute,
	listMyStaysRoute,
	listStaysRoute,
} from "../routes/stays.ts";
import { optionalJsonBody } from "../middleware/optional-json-body.ts";
import { requireOrganizationMembership } from "../services/authorization-service.ts";
import {
	approveResidentApplication,
	getResidentApplication,
	listMyApplications,
	listResidentApplications,
	rejectResidentApplication,
} from "../services/resident-application-service.ts";
import {
	getMyResidentProfile,
	getResident,
	listResidents,
	updateMyResidentProfile,
	updateResident,
} from "../services/resident-service.ts";
import {
	activateStay,
	cancelStay,
	completeStay,
	createStay,
	getStay,
	listMyStays,
	listStays,
} from "../services/stay-service.ts";
import type { AppOpenApi } from "../types/app.ts";

export function mountResidentRoutes(app: AppOpenApi): void {
	// Optional JSON bodies: tolerate `Content-Type: application/json` with an empty body.
	app.use(
		"/api/organizations/:organizationId/resident-applications/:applicationId/reject",
		optionalJsonBody,
	);
	app.use("/api/organizations/:organizationId/stays/:stayId/complete", optionalJsonBody);

	// ---- Resident applications ----
	app.openapi(listResidentApplicationsRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const query = c.req.valid("query");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await listResidentApplications(c.env.DB, membership, query), 200);
	});

	// `mine` before `{applicationId}`. Applicants have no membership, so only authentication is required.
	app.openapi(listMyApplicationsRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		return c.json(await listMyApplications(c.env.DB, c.get("authUser"), organizationId), 200);
	});

	app.openapi(getResidentApplicationRoute, async (c) => {
		const { organizationId, applicationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getResidentApplication(c.env.DB, membership, applicationId), 200);
	});

	app.openapi(approveResidentApplicationRoute, async (c) => {
		const { organizationId, applicationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await approveResidentApplication(c.env.DB, membership, applicationId), 200);
	});

	app.openapi(rejectResidentApplicationRoute, async (c) => {
		const { organizationId, applicationId } = c.req.valid("param");
		const body = c.req.valid("json") ?? {};
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await rejectResidentApplication(c.env.DB, membership, applicationId, body), 200);
	});

	// ---- Residents ----
	app.openapi(listResidentsRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const { q, limit, offset } = c.req.valid("query");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await listResidents(c.env.DB, membership, { search: q, limit, offset }), 200);
	});

	app.openapi(getMyResidentProfileRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getMyResidentProfile(c.env.DB, membership), 200);
	});

	app.openapi(updateMyResidentProfileRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await updateMyResidentProfile(c.env.DB, membership, body), 200);
	});

	app.openapi(getResidentRoute, async (c) => {
		const { organizationId, residentId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getResident(c.env.DB, membership, residentId), 200);
	});

	app.openapi(updateResidentRoute, async (c) => {
		const { organizationId, residentId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await updateResident(c.env.DB, membership, residentId, body), 200);
	});

	// ---- Stays ----
	app.openapi(listStaysRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const query = c.req.valid("query");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await listStays(c.env.DB, membership, query), 200);
	});

	app.openapi(listMyStaysRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await listMyStays(c.env.DB, membership), 200);
	});

	app.openapi(createStayRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await createStay(c.env.DB, membership, body), 201);
	});

	app.openapi(getStayRoute, async (c) => {
		const { organizationId, stayId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getStay(c.env.DB, membership, stayId), 200);
	});

	app.openapi(activateStayRoute, async (c) => {
		const { organizationId, stayId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await activateStay(c.env.DB, membership, stayId), 200);
	});

	app.openapi(completeStayRoute, async (c) => {
		const { organizationId, stayId } = c.req.valid("param");
		const body = c.req.valid("json") ?? {};
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await completeStay(c.env.DB, membership, stayId, body), 200);
	});

	app.openapi(cancelStayRoute, async (c) => {
		const { organizationId, stayId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await cancelStay(c.env.DB, membership, stayId), 200);
	});
}
