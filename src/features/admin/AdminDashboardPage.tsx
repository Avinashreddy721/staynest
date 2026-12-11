import type { ReactNode } from "react";
import { Link } from "react-router";
import { useAuth, useOrganizationId } from "../../auth/useAuth.ts";
import {
	ButtonLink,
	Card,
	ErrorState,
	LoadingBlock,
	PageHeader,
	SectionTitle,
} from "../../components/ui/index.tsx";
import { formatMoney } from "../../lib/money.ts";
import { organizationApi, paymentApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { useRealtimeRefresh } from "../../realtime/useRealtime.ts";

function Stat({ label, value, hint, to }: { label: string; value: ReactNode; hint?: string; to?: string }) {
	const body = (
		<>
			<p className="text-xs font-semibold tracking-wide text-ink/55 uppercase">{label}</p>
			<p className="mt-2 font-display text-4xl font-semibold">{value}</p>
			{hint ? <p className="mt-1 text-xs text-ink/55">{hint}</p> : null}
		</>
	);
	const className = "block rounded-2xl border border-line bg-card p-5";
	return to ? (
		<Link className={`${className} transition-colors hover:border-sage/50`} to={to}>
			{body}
		</Link>
	) : (
		<div className={className}>{body}</div>
	);
}

export function AdminDashboardPage() {
	const organizationId = useOrganizationId();
	const { activeMembership, isManager } = useAuth();
	const { data, error, loading, reload } = useResource(
		() => organizationApi.adminDashboard(organizationId),
		[organizationId],
	);
	const payments = useResource(() => paymentApi.summary(organizationId), [organizationId]);
	useRealtimeRefresh(() => {
		reload();
		payments.reload();
	}, ["application.", "stay.", "inventory.", "payment."]);

	return (
		<>
			<PageHeader
				actions={
					<>
						<ButtonLink to="/admin/stays" variant="secondary">
							Assign a stay
						</ButtonLink>
						<ButtonLink to="/admin/properties">Manage properties</ButtonLink>
					</>
				}
				subtitle={`${activeMembership?.organizationName ?? "Your organization"} at a glance.`}
				title="Overview"
			/>

			{loading && !data ? <LoadingBlock label="Loading dashboard" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}

			{data ? (
				<div className="space-y-8">
					{data.applications.pending > 0 ? (
						<Link
							className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-sun/25 px-5 py-4 text-sm font-semibold text-[#5c4208] transition-colors hover:bg-sun/35"
							to="/admin/applications"
						>
							<span>
								{data.applications.pending} application{data.applications.pending === 1 ? "" : "s"} waiting for review
								{isManager ? "" : " (owners and admins can approve)"}
							</span>
							<span>Review →</span>
						</Link>
					) : null}

					{payments.data && payments.data.submittedCount > 0 ? (
						<Link
							className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-sage/12 px-5 py-4 text-sm font-semibold text-sage-deep transition-colors hover:bg-sage/20"
							to="/admin/payments"
						>
							<span>
								{payments.data.submittedCount} online payment{payments.data.submittedCount === 1 ? "" : "s"} waiting for your confirmation (
								{formatMoney(payments.data.submittedMinor, payments.data.currency)})
							</span>
							<span>Confirm →</span>
						</Link>
					) : null}

					{payments.data ? (
						<section>
							<SectionTitle>Money</SectionTitle>
							<div className="grid gap-4 sm:grid-cols-3">
								<Stat
									hint={` charges`}
									label="Pending"
									to="/admin/payments"
									value={formatMoney(payments.data.pendingMinor, payments.data.currency)}
								/>
								<Stat
									hint={` overdue`}
									label="Overdue"
									to="/admin/payments"
									value={formatMoney(payments.data.overdueMinor, payments.data.currency)}
								/>
								<Stat
									label="Collected this month"
									to="/admin/payments"
									value={formatMoney(payments.data.collectedThisMonthMinor, payments.data.currency)}
								/>
							</div>
						</section>
					) : null}

					<section>
						<SectionTitle>Occupancy</SectionTitle>
						<Card>
							<div className="flex flex-wrap items-end justify-between gap-4">
								<div>
									<p className="font-display text-6xl font-semibold text-sage">{data.beds.occupancyPercent}%</p>
									<p className="mt-1 text-sm text-ink/60">
										{data.beds.occupied} of {data.beds.total - data.beds.outOfService} assignable beds occupied
									</p>
								</div>
								<dl className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-4">
									{[
										["Available", data.beds.available],
										["Occupied", data.beds.occupied],
										["Reserved", data.beds.reserved],
										["Out of service", data.beds.outOfService],
									].map(([label, count]) => (
										<div key={label}>
											<dt className="text-ink/55">{label}</dt>
											<dd className="font-display text-2xl font-semibold">{count}</dd>
										</div>
									))}
								</dl>
							</div>
							<div
								aria-label={`Occupancy ${data.beds.occupancyPercent} percent`}
								aria-valuemax={100}
								aria-valuemin={0}
								aria-valuenow={data.beds.occupancyPercent}
								className="mt-6 h-3 overflow-hidden rounded-full bg-mist"
								role="progressbar"
							>
								<div
									className="h-full rounded-full bg-sage transition-[width]"
									style={{ width: `${Math.min(100, data.beds.occupancyPercent)}%` }}
								/>
							</div>
						</Card>
					</section>

					<section>
						<SectionTitle>Portfolio</SectionTitle>
						<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
							<Stat
								hint={`${data.properties.active} active`}
								label="Properties"
								to="/admin/properties"
								value={data.properties.total}
							/>
							<Stat label="Rooms" value={data.rooms.total} />
							<Stat label="Residents" to="/admin/residents" value={data.residents.total} />
							<Stat label="Pending applications" to="/admin/applications" value={data.applications.pending} />
							<Stat label="Active stays" to="/admin/stays" value={data.stays.active} />
							<Stat label="Planned stays" to="/admin/stays" value={data.stays.planned} />
						</div>
					</section>
				</div>
			) : null}
		</>
	);
}
