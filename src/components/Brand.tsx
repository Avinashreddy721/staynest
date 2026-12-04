import { Link } from "react-router";
import { cx } from "./ui/index.tsx";

export function BrandMark({ className }: { className?: string }) {
	return (
		<svg aria-hidden="true" className={cx("size-8", className)} fill="none" viewBox="0 0 32 32">
			<rect fill="#E2ECE6" height="32" rx="9" width="32" />
			<path
				d="M7 16.2 16 8l9 8.2V24a1 1 0 0 1-1 1h-5.4v-5.6h-5.2V25H8a1 1 0 0 1-1-1v-7.8Z"
				fill="#0D2B2E"
			/>
			<circle cx="16" cy="14" fill="#F2B53B" r="1.9" />
		</svg>
	);
}

export function Brand({
	to = "/",
	tone = "dark",
	className,
}: {
	to?: string;
	tone?: "dark" | "light";
	className?: string;
}) {
	return (
		<Link
			className={cx(
				"inline-flex items-center gap-2.5 font-display text-xl font-semibold tracking-tight",
				tone === "light" ? "text-white" : "text-ink",
				className,
			)}
			to={to}
		>
			<BrandMark />
			StayNest
		</Link>
	);
}
