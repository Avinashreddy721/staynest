import { cx } from "../components/ui/index.tsx";
import { useRealtime } from "./useRealtime.ts";

const LABELS = {
	off: "Realtime off",
	connecting: "Connecting…",
	live: "Live",
	offline: "Reconnecting…",
} as const;

/** Small status pill showing whether live updates are flowing. */
export function LiveIndicator({ tone = "dark" }: { tone?: "dark" | "light" }) {
	const { status } = useRealtime();
	const dot =
		status === "live" ? "bg-emerald-400" : status === "off" ? "bg-ink/30" : "animate-pulse bg-sun";
	return (
		<p
			aria-live="polite"
			className={cx(
				"mt-3 inline-flex items-center gap-2 text-xs font-semibold",
				tone === "dark" ? "text-white/70" : "text-ink/60",
			)}
			title="Updates appear on this screen as they happen"
		>
			<span className={cx("size-2 rounded-full", dot)} />
			{LABELS[status]}
		</p>
	);
}
