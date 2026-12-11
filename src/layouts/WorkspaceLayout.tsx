import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useAuth } from "../auth/useAuth.ts";
import { Brand } from "../components/Brand.tsx";
import { VerifyBanner } from "../components/VerifyBanner.tsx";
import { Button, cx } from "../components/ui/index.tsx";
import { humanize } from "../lib/format.ts";
import { LiveIndicator } from "../realtime/LiveIndicator.tsx";

export type NavItem = {
	to: string;
	label: string;
	end?: boolean;
	icon: ReactNode;
};

function Icon({ d }: { d: string }) {
	return (
		<svg aria-hidden="true" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
			<path d={d} />
		</svg>
	);
}

export const icons = {
	dashboard: <Icon d="M4 13h6V4H4v9Zm0 7h6v-4H4v4Zm10 0h6v-9h-6v9Zm0-16v4h6V4h-6Z" />,
	building: <Icon d="M4 21V5l8-2v18M12 8l8 2v11M8 9h.01M8 13h.01M8 17h.01M16 14h.01M16 18h.01M2 21h20" />,
	inbox: <Icon d="M3 13l3-8h12l3 8v6H3v-6Zm0 0h5a4 4 0 0 0 8 0h5" />,
	users: <Icon d="M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM21 20v-2a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8" />,
	bed: <Icon d="M3 18V6M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5M7 11.5a1.5 1.5 0 1 0 0-.01" />,
	settings: <Icon d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.5-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.5a7.4 7.4 0 0 0 0 2.4l-2 1.5 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z" />,
	user: <Icon d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />,
	doc: <Icon d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h6" />,
	wallet: <Icon d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2M3 7v10a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3M3 7h16a1 1 0 0 1 1 1v3m0 0h-4a2 2 0 0 0 0 4h4v-4Z" />,
	key: <Icon d="M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8Zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3" />,
};

export function WorkspaceLayout({
	area,
	items,
}: {
	area: "Operations" | "Resident";
	items: NavItem[];
}) {
	const { user, activeMembership, memberships, setActiveOrganizationId, logout } = useAuth();
	const [open, setOpen] = useState(false);
	const [signingOut, setSigningOut] = useState(false);
	const { pathname } = useLocation();
	const navigate = useNavigate();

	useEffect(() => {
		setOpen(false);
	}, [pathname]);

	async function handleLogout() {
		setSigningOut(true);
		try {
			await logout();
		} finally {
			navigate("/login", { replace: true });
		}
	}

	const sidebar = (
		<div className="flex h-full flex-col bg-ink text-white">
			<div className="px-5 pt-6 pb-4">
				<Brand tone="light" to="/" />
				<p className="mt-5 text-[11px] font-bold tracking-[0.18em] text-sun uppercase">{area}</p>
				{memberships.length > 1 ? (
					<label className="mt-2 block">
						<span className="sr-only">Organization</span>
						<select
							className="w-full rounded-lg border border-white/20 bg-white/8 px-2.5 py-2 text-sm font-semibold text-white focus:outline-none"
							onChange={(event) => setActiveOrganizationId(event.target.value)}
							value={activeMembership?.organizationId ?? ""}
						>
							{memberships.map((membership) => (
								<option className="text-ink" key={membership.organizationId} value={membership.organizationId}>
									{membership.organizationName} · {humanize(membership.role)}
								</option>
							))}
						</select>
					</label>
				) : (
					<p className="mt-1 truncate font-display text-lg font-semibold">{activeMembership?.organizationName}</p>
				)}
				<LiveIndicator />
			</div>

			<nav aria-label={`${area} navigation`} className="flex-1 overflow-y-auto px-3 py-2">
				<ul className="space-y-1">
					{items.map((item) => (
						<li key={item.to}>
							<NavLink
								className={({ isActive }) =>
									cx(
										"flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors",
										isActive ? "bg-white/14 text-white" : "text-white/70 hover:bg-white/8 hover:text-white",
									)
								}
								end={item.end}
								to={item.to}
							>
								{item.icon}
								{item.label}
							</NavLink>
						</li>
					))}
				</ul>
			</nav>

			<div className="border-t border-white/10 p-4">
				<p className="truncate text-sm font-semibold">{user?.fullName}</p>
				<p className="truncate text-xs text-white/55">
					{user?.email} · {activeMembership ? humanize(activeMembership.role) : ""}
				</p>
				<Button
					className="mt-3 w-full border-white/20 bg-transparent text-white hover:bg-white/10"
					loading={signingOut}
					onClick={handleLogout}
					size="sm"
					variant="secondary"
				>
					Sign out
				</Button>
			</div>
		</div>
	);

	return (
		<div className="min-h-svh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
			<aside className="sticky top-0 hidden h-svh lg:block">{sidebar}</aside>

			<div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-card/95 px-4 py-3 backdrop-blur lg:hidden">
				<Brand />
				<button
					aria-controls="workspace-drawer"
					aria-expanded={open}
					aria-label="Open navigation"
					className="grid size-10 place-items-center rounded-full border border-line"
					onClick={() => setOpen(true)}
					type="button"
				>
					<svg aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" viewBox="0 0 24 24">
						<path d="M4 7h16M4 12h16M4 17h16" />
					</svg>
				</button>
			</div>

			{open ? (
				<div className="fixed inset-0 z-40 lg:hidden" id="workspace-drawer">
					<button
						aria-label="Close navigation"
						className="absolute inset-0 bg-ink/55"
						onClick={() => setOpen(false)}
						type="button"
					/>
					<div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl">{sidebar}</div>
				</div>
			) : null}

			<main className="min-w-0 px-4 py-7 sm:px-8 lg:px-10 lg:py-10">
				<div className="mx-auto max-w-6xl">
					<VerifyBanner />
					<Outlet />
				</div>
			</main>
		</div>
	);
}
