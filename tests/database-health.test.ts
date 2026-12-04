import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { app } from "../worker/app.ts";
import { hasRequiredSchema } from "../worker/repositories/database-health-repository.ts";
import { getDatabaseHealth } from "../worker/services/database-health-service.ts";

describe("database health repository", () => {
	it("finds the six StayNest tables after migrations", async () => {
		await expect(hasRequiredSchema(env.DB)).resolves.toBe(true);
	});
});

describe("database health service", () => {
	it("reports the database as ready", async () => {
		await expect(getDatabaseHealth(env.DB)).resolves.toEqual({
			status: "ok",
			database: "ready",
		});
	});
});

describe("GET /api/db/health", () => {
	it("returns the connectivity payload", async () => {
		const response = await app.request("/api/db/health", {}, env);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			status: "ok",
			database: "ready",
		});
	});
});
