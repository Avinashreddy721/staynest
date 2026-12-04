import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { app } from "../worker/app.ts";
import { getHealthStatus } from "../worker/services/health-service.ts";

describe("health service", () => {
	it("reports StayNest as available", () => {
		expect(getHealthStatus()).toEqual({
			status: "ok",
			application: "StayNest",
		});
	});
});

describe("GET /api/health", () => {
	it("returns the health payload", async () => {
		const response = await app.request("/api/health", {}, env);

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("application/json");
		expect(await response.json()).toEqual({
			status: "ok",
			application: "StayNest",
		});
	});
});

describe("OpenAPI document", () => {
	it("describes the system endpoints", async () => {
		const response = await app.request("/api/openapi.json", {}, env);
		expect(response.status).toBe(200);

		const document = (await response.json()) as {
			paths?: Record<string, unknown>;
		};

		expect(document.paths?.["/api/health"]).toBeTruthy();
		expect(document.paths?.["/api/db/health"]).toBeTruthy();
	});
});

describe("unknown API routes", () => {
	it("returns JSON 404", async () => {
		const response = await app.request("/api/missing", {}, env);

		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ message: "Not Found" });
	});
});
