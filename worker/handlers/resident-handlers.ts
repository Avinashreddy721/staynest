import {
	approveResidentApplicationRoute,
	getResidentApplicationRoute,
	listMyApplicationsAcrossRoute,
	listMyApplicationsRoute,
	listResidentApplicationsRoute,
	rejectResidentApplicationRoute,
	submitResidentApplicationRoute,
	withdrawResidentApplicationRoute,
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
	listMyApplicationsAcrossOrganizations,
	listResidentApplications,
	rejectResidentApplication,
	submitResidentApplication,
	withdrawMyApplication,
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
import { emitRealtime, type RealtimeEmit } from "../services/realtime-service.ts";
import type { StayResponse } from "../../shared/types/stays.ts";
import type { AppOpenApi } from "../types/app.ts";

function stayEvents(stay: StayResponse, message: string, userId?: string | null): RealtimeEmit[] {
	const events: RealtimeEmit[] = [
		{
			channel: { kind: "org", organizationId: stay.organizationId },
			type: "stay.changed",
			entityId: stay.id,
			message,
		},
		{
			channel: { kind: "org", organizationId: stay.organizationId },
			type: "inventory.changed",
			entityId: stay.bedId,
		},
	];
	if (userId) {
		events.push({ channel: { kind: "user", userId }, type: "stay.changed", entityId: stay.id, message });
	}
	return events;
}

export function mountResidentRoutes(app: AppOpenApi): void {
	// Optional JSON bodies: tolerate `Content-Type: application/json` with an empty body.
	app.use(
		"/api/organizations/:organizationId/resident-applications/:applicationId/reject",
		optionalJsonBody,
	);
	app.use("/api/organizations/:organizationId/stays/:stayId/complete", optionalJsonBody);
	app.use("/api/organizations/:organizationId/resident-applications/:applicationId/approve", optionalJsonBody);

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
		const body = c.req.valid("json") ?? {};
		const result = await approveResidentApplication(c.env.DB, membership, applicationId, body);
		const events: RealtimeEmit[] = [
			{
				channel: { kind: "user", userId: result.application.userId },
				type: "application.approved",
				entityId: result.application.id,
				message: result.stay
					? `Your application was approved. Bed ${result.stay.bedLabel} in ${result.stay.roomName} is reserved for you.`
					: "Your application was approved. Welcome!",
			},
			{
				channel: { kind: "org", organizationId },
				type: "application.approved",
				entityId: result.application.id,
				message: `${result.application.applicantName} was approved`,
			},
		];
		if (result.stay) {
			events.push(...stayEvents(result.stay, "Bed reserved for a new resident", result.application.userId));
		}
		if (result.charges.length > 0) {
			events.push(
				{
					channel: { kind: "user", userId: result.application.userId },
					type: "payment.created",
					message: "New charges are waiting on your Payments page",
				},
				{ channel: { kind: "org", organizationId }, type: "payment.created" },
			);
		}
		await emitRealtime(c, events);
		return c.json(result, 200);
	});

	app.openapi(rejectResidentApplicationRoute, async (c) => {
		const { organizationId, applicationId } = c.req.valid("param");
		const body = c.req.valid("json") ?? {};
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const result = await rejectResidentApplication(c.env.DB, membership, applicationId, body);
		await emitRealtime(c, [
			{
				channel: { kind: "user", userId: result.application.userId },
				type: "application.rejected",
				entityId: result.application.id,
				message: "Your application was not accepted",
			},
			{ channel: { kind: "org", organizationId }, type: "application.rejected", entityId: result.application.id },
		]);
		return c.json(result, 200);
	});

	app.openapi(submitResidentApplicationRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const body = c.req.valid("json");
		const { response, applicantName } = await submitResidentApplication(
			c.env.DB,
			c.get("authUser"),
			organizationId,
			body,
		);
		await emitRealtime(c, [
			{
				channel: { kind: "org", organizationId },
				type: "application.submitted",
				entityId: response.application.id,
				message: `${applicantName} applied for a room`,
			},
		]);
		return c.json(response, 201);
	});

	app.openapi(withdrawResidentApplicationRoute, async (c) => {
		const { organizationId, applicationId } = c.req.valid("param");
		const response = await withdrawMyApplication(
			c.env.DB,
			c.get("authUser"),
			organizationId,
			applicationId,
		);
		await emitRealtime(c, [
			{
				channel: { kind: "org", organizationId },
				type: "application.withdrawn",
				entityId: applicationId,
				message: "An applicant withdrew their application",
			},
		]);
		return c.json(response, 200);
	});

	app.openapi(listMyApplicationsAcrossRoute, async (c) => {
		return c.json(await listMyApplicationsAcrossOrganizations(c.env.DB, c.get("authUser")), 200);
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
		const stay = await createStay(c.env.DB, membership, body);
		await emitRealtime(c, stayEvents(stay, "A stay was created for you", stay.residentUserId));
		return c.json(stay, 201);
	});

	app.openapi(getStayRoute, async (c) => {
		const { organizationId, stayId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getStay(c.env.DB, membership, stayId), 200);
	});

	app.openapi(activateStayRoute, async (c) => {
		const { organizationId, stayId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const stay = await activateStay(c.env.DB, membership, stayId);
		await emitRealtime(c, stayEvents(stay, `Your stay in ${stay.roomName} is now active`, stay.residentUserId));
		return c.json(stay, 200);
	});

	app.openapi(completeStayRoute, async (c) => {
		const { organizationId, stayId } = c.req.valid("param");
		const body = c.req.valid("json") ?? {};
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const stay = await completeStay(c.env.DB, membership, stayId, body);
		await emitRealtime(c, stayEvents(stay, "Your stay was marked completed", stay.residentUserId));
		return c.json(stay, 200);
	});

	app.openapi(cancelStayRoute, async (c) => {
		const { organizationId, stayId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const stay = await cancelStay(c.env.DB, membership, stayId);
		await emitRealtime(c, stayEvents(stay, "Your planned stay was cancelled", stay.residentUserId));
		return c.json(stay, 200);
	});
}
