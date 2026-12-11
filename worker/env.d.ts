/**
 * Optional runtime secrets configured by the operator.
 * BOOTSTRAP_SECRET enables one-time first-owner bootstrap when set.
 * PLATFORM_ADMIN_SECRET enables the operator endpoint that activates or changes
 * an organization's subscription (see worker/routes/platform-admin.ts).
 */
interface Env {
	BOOTSTRAP_SECRET?: string;
	PLATFORM_ADMIN_SECRET?: string;
}

declare namespace Cloudflare {
	interface Env {
		BOOTSTRAP_SECRET?: string;
		PLATFORM_ADMIN_SECRET?: string;
	}
}
