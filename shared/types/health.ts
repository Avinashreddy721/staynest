export const applicationName = "StayNest" as const;

export type HealthResponse = {
	status: "ok";
	application: typeof applicationName;
};
