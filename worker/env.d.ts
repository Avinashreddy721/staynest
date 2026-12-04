/**
 * Optional runtime secrets configured by the operator.
 * BOOTSTRAP_SECRET enables one-time first-owner bootstrap when set.
 */
interface Env {
	BOOTSTRAP_SECRET?: string;
}

declare namespace Cloudflare {
	interface Env {
		BOOTSTRAP_SECRET?: string;
	}
}
