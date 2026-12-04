import { useEffect, useState } from "react";
import { fetchHealth } from "../lib/api.ts";

type HealthState = "loading" | "connected" | "unreachable";

/** Compact API status indicator for the site footer (GET /api/health). */
export function HealthStatus() {
	const [state, setState] = useState<HealthState>("loading");

	useEffect(() => {
		let ignore = false;
		fetchHealth()
			.then(() => {
				if (!ignore) {
					setState("connected");
				}
			})
			.catch(() => {
				if (!ignore) {
					setState("unreachable");
				}
			});
		return () => {
			ignore = true;
		};
	}, []);

	const label =
		state === "loading" ? "Checking service" : state === "connected" ? "All systems normal" : "Service unreachable";
	const dot =
		state === "connected" ? "bg-emerald-400" : state === "unreachable" ? "bg-red-400" : "bg-white/40";

	return (
		<p aria-live="polite" className="inline-flex items-center gap-2 text-xs text-white/60">
			<span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
			{label}
		</p>
	);
}
