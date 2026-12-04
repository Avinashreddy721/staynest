import {
	getOrganizationRoute,
	listPublicOrganizationsRoute,
	updateOrganizationRoute,
} from "../routes/organizations.ts";
import { requireOrganizationMembership } from "../services/authorization-service.ts";
import {
	getOrganization,
	listPublicOrganizations,
	updateOrganization,
} from "../services/organization-service.ts";
import type { AppOpenApi } from "../types/app.ts";

export function mountOrganizationRoutes(app: AppOpenApi): void {
	// Registered before `/{organizationId}` so "public" is never parsed as an id.
	app.openapi(listPublicOrganizationsRoute, async (c) => {
		const page = c.req.valid("query");
		return c.json(await listPublicOrganizations(c.env.DB, page), 200);
	});

	app.openapi(getOrganizationRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(
			c.env.DB,
			c.get("authUser"),
			organizationId,
		);
		return c.json(await getOrganization(c.env.DB, membership), 200);
	});

	app.openapi(updateOrganizationRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(
			c.env.DB,
			c.get("authUser"),
			organizationId,
		);
		return c.json(await updateOrganization(c.env.DB, membership, body), 200);
	});
}
