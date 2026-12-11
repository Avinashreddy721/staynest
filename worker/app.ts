import { OpenAPIHono } from "@hono/zod-openapi";
import { swaggerUI } from "@hono/swagger-ui";
import { clearAuthCookies, issueSessionCookies } from "./lib/auth-cookies-response.ts";
import { AppError } from "./lib/errors.ts";
import { optionalAuthentication } from "./middleware/authentication.ts";
import { csrfGuard } from "./middleware/csrf.ts";
import { mountInventoryRoutes } from "./handlers/inventory-handlers.ts";
import { mountOrganizationRoutes } from "./handlers/organization-handlers.ts";
import { mountPaymentRoutes } from "./handlers/payment-handlers.ts";
import { mountPlatformRoutes } from "./handlers/platform-handlers.ts";
import { mountSaasRoutes } from "./handlers/saas-handlers.ts";
import { mountResidentRoutes } from "./handlers/resident-handlers.ts";
import { handleError } from "./middleware/error-handler.ts";
import { originGuard } from "./middleware/origin.ts";
import { requestLogger } from "./middleware/request-logger.ts";
import {
	changePasswordRoute,
	forgotPasswordRoute,
	loginRoute,
	logoutRoute,
	meRoute,
	registerRoute,
	resendVerificationRoute,
	resetPasswordRoute,
	verifyEmailRoute,
} from "./routes/auth.ts";
import { databaseHealthRoute } from "./routes/database-health.ts";
import { healthRoute } from "./routes/health.ts";
import {
	buildAuthUserResponse,
	changePassword,
	createAuthContext,
	forgotPassword,
	loginUser,
	registerUser,
	resendVerification,
	resetPassword,
	verifyEmail,
} from "./services/auth-service.ts";
import {
	DatabaseUnavailableError,
	getDatabaseHealth,
} from "./services/database-health-service.ts";
import { getHealthStatus } from "./services/health-service.ts";
import { emitRealtime } from "./services/realtime-service.ts";
import { revokeCurrentSession } from "./services/session-service.ts";
import type { AppEnv } from "./types/app.ts";

export const app = new OpenAPIHono<AppEnv>();

app.use("*", requestLogger);
app.use("/api/*", optionalAuthentication);
app.use("/api/*", originGuard);
app.use("/api/*", csrfGuard);
app.onError(handleError);

app.openapi(healthRoute, (c) => {
	return c.json(getHealthStatus(), 200);
});

app.openapi(databaseHealthRoute, async (c) => {
	try {
		const health = await getDatabaseHealth(c.env.DB);
		return c.json(health, 200);
	} catch (error) {
		console.error(
			JSON.stringify({
				message: "database health check failed",
				path: c.req.path,
				error: error instanceof Error ? error.message : "unknown error",
			}),
		);

		if (error instanceof DatabaseUnavailableError) {
			return c.json({ message: "Database unavailable" as const }, 503);
		}

		return c.json({ message: "Database unavailable" as const }, 503);
	}
});

app.openapi(registerRoute, async (c) => {
	const body = c.req.valid("json");
	const ctx = createAuthContext(c.env, c.req.raw);
	const result = await registerUser(ctx, {
		fullName: body.fullName,
		email: body.email,
		password: body.password,
		organizationId: body.organizationId,
		requestedPropertyId: body.requestedPropertyId,
		details: {
			phone: body.phone,
			desiredMoveInDate: body.desiredMoveInDate,
			preferredSharing: body.preferredSharing,
			occupation: body.occupation,
			emergencyContactName: body.emergencyContactName,
			emergencyContactPhone: body.emergencyContactPhone,
			notes: body.notes,
		},
	});
	await emitRealtime(c, [
		{
			channel: { kind: "org", organizationId: body.organizationId },
			type: "application.submitted",
			message: `${body.fullName} applied for a room`,
		},
	]);
	return c.json(result, 201);
});

app.openapi(verifyEmailRoute, async (c) => {
	const body = c.req.valid("json");
	const ctx = createAuthContext(c.env, c.req.raw);
	const result = await verifyEmail(ctx, body.token);
	return c.json(result, 200);
});

app.openapi(resendVerificationRoute, async (c) => {
	const body = c.req.valid("json");
	const ctx = createAuthContext(c.env, c.req.raw);
	const result = await resendVerification(ctx, body.email);
	return c.json(result, 200);
});

app.openapi(loginRoute, async (c) => {
	const body = c.req.valid("json");
	const ctx = createAuthContext(c.env, c.req.raw);
	const result = await loginUser(ctx, body.email, body.password);
	issueSessionCookies(c, result.session.rawToken);
	return c.json(
		{
			message: "Logged in successfully",
			user: result.user,
		},
		200,
	);
});

app.openapi(logoutRoute, async (c) => {
	const session = c.get("authSession");
	if (!session) {
		throw new AppError("Unauthorized", 401);
	}
	await revokeCurrentSession(c.env.DB, session.id);
	clearAuthCookies(c);
	return c.json({ message: "Logged out successfully" }, 200);
});

app.openapi(meRoute, async (c) => {
	const user = c.get("authUser");
	if (!user) {
		throw new AppError("Unauthorized", 401);
	}
	const payload = await buildAuthUserResponse(c.env.DB, user);
	return c.json(payload, 200);
});

app.openapi(changePasswordRoute, async (c) => {
	const user = c.get("authUser");
	const session = c.get("authSession");
	if (!user || !session) {
		throw new AppError("Unauthorized", 401);
	}
	const body = c.req.valid("json");
	const ctx = createAuthContext(c.env, c.req.raw);
	const result = await changePassword(
		ctx,
		user.id,
		session.id,
		body.currentPassword,
		body.newPassword,
	);
	return c.json(result, 200);
});

app.openapi(forgotPasswordRoute, async (c) => {
	const body = c.req.valid("json");
	const ctx = createAuthContext(c.env, c.req.raw);
	const result = await forgotPassword(ctx, body.email);
	return c.json(result, 200);
});

app.openapi(resetPasswordRoute, async (c) => {
	const body = c.req.valid("json");
	const ctx = createAuthContext(c.env, c.req.raw);
	const result = await resetPassword(ctx, body.token, body.newPassword);
	return c.json(result, 200);
});

// Domain routes. Every handler resolves the caller's membership for the path's
// organizationId from D1 (see services/authorization-service.ts) before any data access.
mountPlatformRoutes(app);
mountOrganizationRoutes(app);
mountInventoryRoutes(app);
mountResidentRoutes(app);
mountPaymentRoutes(app);
mountSaasRoutes(app);

app.doc("/api/openapi.json", (c) => ({
	openapi: "3.0.0",
	info: {
		title: "StayNest API",
		version: "0.0.0",
		description:
			"StayNest HTTP API. Includes health checks, cookie-based authentication, and tenant-scoped property, resident, and stay management.",
	},
	servers: [
		{
			url: new URL(c.req.url).origin,
			description: "Current origin",
		},
	],
}));

app.get(
	"/api/docs",
	swaggerUI({
		url: "/api/openapi.json",
		title: "StayNest API",
	}),
);

app.notFound((c) => {
	if (c.req.path.startsWith("/api/")) {
		return c.json({ message: "Not Found" }, 404);
	}

	return new Response(null, { status: 404 });
});

