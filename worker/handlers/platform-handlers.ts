import { NotFoundError } from "../lib/errors.ts";
import { firstOwnerRoute } from "../routes/bootstrap.ts";
import { adminDashboardRoute, residentDashboardRoute } from "../routes/dashboard.ts";
import { devEmailOutboxRoute } from "../routes/dev.ts";
import { requireOrganizationMembership } from "../services/authorization-service.ts";
import { createFirstOwner } from "../services/bootstrap-service.ts";
import { getAdminDashboard, getResidentDashboard } from "../services/dashboard-service.ts";
import { getLocalEmailOutbox } from "../services/email-service.ts";
import { appEnvFromBindings } from "../services/session-service.ts";
import type { AppOpenApi } from "../types/app.ts";

export function mountPlatformRoutes(app: AppOpenApi): void {
	app.openapi(adminDashboardRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getAdminDashboard(c.env.DB, membership), 200);
	});

	app.openapi(residentDashboardRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getResidentDashboard(c.env.DB, membership), 200);
	});

	app.openapi(firstOwnerRoute, async (c) => {
		const body = c.req.valid("json");
		const result = await createFirstOwner(
			{ db: c.env.DB, bootstrapSecret: c.env.BOOTSTRAP_SECRET },
			{
				secret: body.secret,
				orgName: body.organizationName,
				orgSlug: body.organizationSlug,
				fullName: body.fullName,
				email: body.email,
				password: body.password,
			},
		);
		return c.json(result, 201);
	});

	app.openapi(devEmailOutboxRoute, async (c) => {
		const appEnv = appEnvFromBindings(c.env);
		if (appEnv === "production") {
			throw new NotFoundError();
		}
		const query = c.req.valid("query");
		let items = [...getLocalEmailOutbox()];
		if (query.email) {
			const email = query.email.trim().toLowerCase();
			items = items.filter((item) => item.to === email);
		}
		if (query.kind) {
			items = items.filter((item) => item.kind === query.kind);
		}
		return c.json({ items: items.reverse() }, 200);
	});
}
