import { applicationName, type HealthResponse } from "../../shared/types/health.ts";

export function getHealthStatus(): HealthResponse {
	return {
		status: "ok",
		application: applicationName,
	};
}
