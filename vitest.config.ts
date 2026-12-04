import path from "node:path";
import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
	plugins: [
		cloudflareTest(async () => {
			const migrations = await readD1Migrations(path.join(rootDir, "migrations"));

			return {
				wrangler: {
					configPath: "./wrangler.jsonc",
				},
				miniflare: {
					bindings: {
						TEST_MIGRATIONS: migrations,
						APP_ENV: "test",
						ALLOWED_ORIGINS: "http://localhost:5173",
						SESSION_TTL_SECONDS: "604800",
						BOOTSTRAP_SECRET: "test-bootstrap-secret-value",
					},
				},
			};
		}),
	],
	test: {
		include: ["tests/**/*.test.ts"],
		setupFiles: ["./tests/apply-migrations.ts"],
	},
});
