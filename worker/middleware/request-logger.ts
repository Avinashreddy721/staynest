import { createMiddleware } from "hono/factory";

export const requestLogger = createMiddleware(async (c, next) => {
	const startedAt = Date.now();
	await next();
	console.log(
		JSON.stringify({
			message: "request completed",
			method: c.req.method,
			path: c.req.path,
			status: c.res.status,
			durationMs: Date.now() - startedAt,
		}),
	);
});
