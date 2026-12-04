import type { DatabaseHealthResponse } from "../../shared/types/database-health.ts";
import { hasRequiredSchema } from "../repositories/database-health-repository.ts";

export class DatabaseUnavailableError extends Error {
	constructor() {
		super("Database unavailable");
		this.name = "DatabaseUnavailableError";
	}
}

export async function getDatabaseHealth(db: D1Database): Promise<DatabaseHealthResponse> {
	const ready = await hasRequiredSchema(db);

	if (!ready) {
		throw new DatabaseUnavailableError();
	}

	return {
		status: "ok",
		database: "ready",
	};
}
