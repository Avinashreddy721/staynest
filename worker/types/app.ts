import type { OpenAPIHono } from "@hono/zod-openapi";
import type { UserRow } from "../repositories/user-repository.ts";
import type { SessionRow } from "../repositories/session-repository.ts";
import type { AppEnvironmentName } from "../config/auth.ts";

export type AppVariables = {
	authUser: UserRow | null;
	authSession: SessionRow | null;
	appEnv: AppEnvironmentName;
	csrfToken: string | null;
};

export type AppEnv = {
	Bindings: Env;
	Variables: AppVariables;
};

export type AppOpenApi = OpenAPIHono<AppEnv>;
