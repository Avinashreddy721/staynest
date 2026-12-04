import { app } from "./app.ts";

export default {
	fetch(request, env, executionContext) {
		return app.fetch(request, env, executionContext);
	},
} satisfies ExportedHandler<Env>;
