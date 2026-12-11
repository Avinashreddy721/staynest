import { app } from "./app.ts";

// Durable Object classes must be exported from the Worker entry module.
export { RealtimeHub } from "./realtime/realtime-hub.ts";

export default {
	fetch(request, env, executionContext) {
		return app.fetch(request, env, executionContext);
	},
} satisfies ExportedHandler<Env>;
