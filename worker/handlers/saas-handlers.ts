import { resolveAllowedOrigins } from "../config/auth.ts";
import { timingSafeEqualString } from "../lib/crypto.ts";
import { issueSessionCookies } from "../lib/auth-cookies-response.ts";
import { ForbiddenError, NotFoundError, UnauthorizedError, ValidationAppError } from "../lib/errors.ts";
import {
	createOrganizationRoute,
	getSubscriptionRoute,
	listPlansRoute,
	operatorSetSubscriptionRoute,
	signupOrganizationRoute,
} from "../routes/saas.ts";
import {
	assertCanViewApplications,
	requireAuthenticatedUser,
	requireOrganizationMembership,
} from "../services/authorization-service.ts";
import { createAuthContext } from "../services/auth-service.ts";
import { getRealtimeStub } from "../services/realtime-service.ts";
import { createOrganizationForUser, signupOrganization } from "../services/signup-service.ts";
import {
	getOrganizationSubscription,
	listPublicPlans,
	setOrganizationSubscription,
} from "../services/subscription-service.ts";
import type { AppOpenApi } from "../types/app.ts";

export function mountSaasRoutes(app: AppOpenApi): void {
	app.openapi(listPlansRoute, async (c) => {
		return c.json(await listPublicPlans(c.env.DB), 200);
	});

	app.openapi(signupOrganizationRoute, async (c) => {
		const body = c.req.valid("json");
		const ctx = createAuthContext(c.env, c.req.raw);
		const result = await signupOrganization(ctx, {
			organizationName: body.organizationName,
			organizationSlug: body.organizationSlug,
			fullName: body.fullName,
			email: body.email,
			password: body.password,
		});
		issueSessionCookies(c, result.session.rawToken);
		return c.json(
			{ message: result.message, organization: result.organization, user: result.user },
			201,
		);
	});

	app.openapi(createOrganizationRoute, async (c) => {
		const body = c.req.valid("json");
		const user = requireAuthenticatedUser(c.get("authUser"));
		const ctx = createAuthContext(c.env, c.req.raw);
		return c.json(await createOrganizationForUser(ctx, user.id, body), 201);
	});

	app.openapi(getSubscriptionRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getOrganizationSubscription(c.env.DB, membership), 200);
	});

	app.openapi(operatorSetSubscriptionRoute, async (c) => {
		const configured = c.env.PLATFORM_ADMIN_SECRET;
		if (!configured) {
			// Feature is off until the operator sets the secret; do not reveal that it exists.
			throw new NotFoundError();
		}
		const provided = c.req.header("X-Platform-Secret") ?? "";
		if (!(await timingSafeEqualString(provided, configured))) {
			throw new ForbiddenError("Invalid platform secret");
		}
		const { organizationId } = c.req.valid("param");
		const body = c.req.valid("json");
		return c.json(await setOrganizationSubscription(c.env.DB, organizationId, body), 200);
	});

	// ---- Realtime (WebSocket) ----
	// Plain routes: a WebSocket upgrade has no JSON body or response to describe in OpenAPI.
	// The Worker authenticates the cookie session, checks the Origin (cross-site
	// WebSocket hijacking defense), then hands the upgrade to the right Durable Object.
	const assertWebSocketRequest = (c: { req: { header: (name: string) => string | undefined }; env: Env }) => {
		if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
			throw new ValidationAppError("Expected a WebSocket upgrade request");
		}
		const allowed = resolveAllowedOrigins(c.env.ALLOWED_ORIGINS);
		const origin = c.req.header("Origin");
		if (!origin || !allowed.includes(origin)) {
			throw new ForbiddenError("Invalid request origin");
		}
	};

	app.get("/api/organizations/:organizationId/realtime", async (c) => {
		assertWebSocketRequest(c);
		const organizationId = c.req.param("organizationId");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		assertCanViewApplications(membership);
		const stub = getRealtimeStub(c.env, { kind: "org", organizationId: membership.organizationId });
		return stub.fetch(c.req.raw);
	});

	app.get("/api/realtime/me", async (c) => {
		assertWebSocketRequest(c);
		const user = c.get("authUser");
		if (!user) {
			throw new UnauthorizedError();
		}
		const stub = getRealtimeStub(c.env, { kind: "user", userId: user.id });
		return stub.fetch(c.req.raw);
	});
}
