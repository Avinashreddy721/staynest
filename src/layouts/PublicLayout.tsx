import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { useAuth } from "../auth/useAuth.ts";
import { homePathFor } from "../auth/roles.ts";
import { Brand } from "../components/Brand.tsx";
import { HealthStatus } from "../components/HealthStatus.tsx";
import { ButtonLink, cx } from "../components/ui/index.tsx";

const navLinks = [
	{ to: "/#how", label: "How it works" },
	{ to: "/#properties", label: "Stays" },
	{ to: "/#pricing", label: "Pricing" },
	{ to: "/#contact", label: "Help" },
];

function ScrollToHash() {
	const { hash, pathname } = useLocation();
	useEffect(() => {
		if (hash) {
			const target = document.getElementById(hash.slice(1));
			if (target) {
				target.scrollIntoView({ behavior: "smooth", block: "start" });
				return;
			}
		}
		window.scrollTo({ top: 0 });
	}, [hash, pathname]);
	return null;
}

export function PublicLayout() {
	const { pathname } = useLocation();
	const { user, memberships } = useAuth();
	const [open, setOpen] = useState(false);
	const overlay = pathname === "/";

	useEffect(() => {
		setOpen(false);
	}, [pathname]);

	return (
		<div className="flex min-h-svh flex-col">
			<ScrollToHash />
			<header
				className={cx(
					"z-30 w-full",
					overlay ? "absolute inset-x-0 top-0 text-white" : "relative border-b border-line bg-card/90 text-ink",
				)}
			>
				<div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
					<Brand tone={overlay ? "light" : "dark"} />

					<nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
						{navLinks.map((link) => (
							<Link
								className="rounded-full px-4 py-2 text-sm font-semibold opacity-85 transition-opacity hover:opacity-100"
								key={link.to}
								to={link.to}
							>
								{link.label}
							</Link>
						))}
					</nav>

					<div className="hidden items-center gap-2 md:flex">
						{user ? (
							<ButtonLink to={homePathFor(memberships)} variant={overlay ? "light" : "primary"}>
								Open workspace
							</ButtonLink>
						) : (
							<>
								<ButtonLink to="/login" variant={overlay ? "ghost" : "secondary"} className={overlay ? "text-white hover:bg-white/10 hover:text-white" : ""}>
									Sign in
								</ButtonLink>
								<ButtonLink to="/signup" variant={overlay ? "light" : "primary"}>
									Start free trial
								</ButtonLink>
							</>
						)}
					</div>

					<button
						aria-controls="mobile-nav"
						aria-expanded={open}
						aria-label={open ? "Close menu" : "Open menu"}
						className="grid size-10 place-items-center rounded-full border border-current/25 md:hidden"
						onClick={() => setOpen((value) => !value)}
						type="button"
					>
						<svg aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
							{open ? <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" /> : <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />}
						</svg>
					</button>
				</div>

				{open ? (
					<nav
						aria-label="Mobile"
						className="mx-4 mb-3 rounded-2xl border border-line bg-card p-3 text-ink shadow-xl md:hidden"
						id="mobile-nav"
					>
						<ul className="grid gap-1">
							{navLinks.map((link) => (
								<li key={link.to}>
									<Link className="block rounded-xl px-4 py-3 text-sm font-semibold hover:bg-mist" to={link.to}>
										{link.label}
									</Link>
								</li>
							))}
						</ul>
						<div className="mt-3 grid gap-2 border-t border-line pt-3">
							{user ? (
								<ButtonLink to={homePathFor(memberships)}>Open workspace</ButtonLink>
							) : (
								<>
									<ButtonLink to="/signup">Start free trial</ButtonLink>
									<ButtonLink to="/register" variant="secondary">
										Apply for a bed
									</ButtonLink>
									<ButtonLink to="/login" variant="secondary">
										Sign in
									</ButtonLink>
								</>
							)}
						</div>
					</nav>
				) : null}
			</header>

			<main className="flex-1">
				<Outlet />
			</main>

			<footer className="bg-ink text-white" id="contact">
				<div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
					<div>
						<Brand tone="light" />
						<p className="mt-4 max-w-sm text-sm leading-6 text-white/65">
							Beds, residents and stays for hostels and PGs. Built so the front desk can answer
							“who is in which bed?” in one glance.
						</p>
					</div>
					<div>
						<h2 className="font-sans text-xs font-bold tracking-[0.16em] text-sun uppercase">Explore</h2>
						<ul className="mt-4 space-y-2.5 text-sm text-white/80">
							<li><Link className="hover:text-white" to="/#how">How it works</Link></li>
							<li><Link className="hover:text-white" to="/#properties">Find a hostel</Link></li>
							<li><Link className="hover:text-white" to="/signup">Run a hostel on StayNest</Link></li>
							<li><Link className="hover:text-white" to="/register">Apply as a resident</Link></li>
							<li><Link className="hover:text-white" to="/login">Sign in</Link></li>
						</ul>
					</div>
					<div>
						<h2 className="font-sans text-xs font-bold tracking-[0.16em] text-sun uppercase">Need help?</h2>
						<ul className="mt-4 space-y-2.5 text-sm text-white/80">
							<li>Contact your hostel using the details on its listing.</li>
							<li><Link className="hover:text-white" to="/forgot-password">Forgot your password?</Link></li>
							<li><Link className="hover:text-white" to="/verify-email">Verify your email</Link></li>
						</ul>
					</div>
				</div>
				<div className="border-t border-white/10">
					<div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-5 text-xs text-white/55 sm:px-8">
						<p>© {new Date().getFullYear()} StayNest</p>
						<HealthStatus />
					</div>
				</div>
			</footer>
		</div>
	);
}
