import type { PublicOrganization } from "../../shared/types/organization.ts";
import { Link } from "react-router";
import { ButtonLink, Badge, EmptyState, ErrorState, LoadingBlock } from "../components/ui/index.tsx";
import { genderLabel } from "../lib/format.ts";
import { publicApi } from "../lib/services.ts";
import { useResource } from "../lib/useResource.ts";

const steps = [
	{
		title: "Apply",
		body: "Pick your hostel, create an account and verify your email. Your application reaches the property team instantly.",
	},
	{
		title: "Get approved",
		body: "An owner or admin reviews each application. You can follow the status from your own account.",
	},
	{
		title: "Settle in",
		body: "The team assigns your room and bed. Your stay, property details and contacts live in one place.",
	},
];

export function LandingPage() {
	return (
		<>
			<Hero />
			<HowItWorks />
			<Listings />
			<ForOperators />
		</>
	);
}


function Hero() {
	return (
		<section className="hero-atmosphere hero-grain relative isolate flex min-h-[94svh] items-end overflow-hidden text-white">
			<div className="relative z-10 mx-auto w-full max-w-7xl px-5 pt-36 pb-16 sm:px-8 sm:pb-24">
				<p className="text-xs font-bold tracking-[0.28em] text-sun uppercase">Hostel & PG operations</p>
				<h1 className="mt-5 max-w-4xl font-display text-[clamp(3rem,9vw,7.5rem)] leading-[0.95] font-semibold tracking-tight text-balance">
					StayNest
					<span className="block text-[0.42em] leading-[1.1] font-medium text-white/85 italic">
						a calmer way to run every bed.
					</span>
				</h1>
				<p className="mt-7 max-w-xl text-base leading-7 text-white/80 sm:text-lg">
					Applications, residents and room assignments for hostels and PGs, in one place your whole
					team can trust.
				</p>
				<div className="mt-9 flex flex-wrap gap-3">
					<ButtonLink size="lg" to="/register" variant="light">
						Apply for a bed
					</ButtonLink>
					<ButtonLink
						className="border border-white/35 text-white hover:bg-white/10 hover:text-white"
						size="lg"
						to="/login"
						variant="ghost"
					>
						Sign in
					</ButtonLink>
				</div>
			</div>
		</section>
	);
}

function HowItWorks() {
	return (
		<section className="bg-paper py-20 sm:py-28" id="how">
			<div className="mx-auto max-w-7xl px-5 sm:px-8">
				<div className="grid gap-12 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-20">
					<div>
						<p className="text-xs font-bold tracking-[0.2em] text-sage uppercase">How it works</p>
						<h2 className="mt-3 font-display text-4xl leading-tight font-semibold text-balance sm:text-5xl">
							From first hello to your own bed.
						</h2>
						<p className="mt-5 max-w-md text-base leading-7 text-ink/70">
							StayNest keeps residents and operators on the same page. No spreadsheets, no lost
							messages, no double-booked beds.
						</p>
					</div>
					<ol className="divide-y divide-line border-y border-line">
						{steps.map((step, index) => (
							<li className="grid grid-cols-[3.5rem_1fr] gap-4 py-7 sm:grid-cols-[5rem_1fr]" key={step.title}>
								<span className="font-display text-4xl font-semibold text-sage/40 sm:text-5xl">
									{String(index + 1).padStart(2, "0")}
								</span>
								<div>
									<h3 className="font-display text-2xl font-semibold">{step.title}</h3>
									<p className="mt-1.5 max-w-lg text-sm leading-6 text-ink/70">{step.body}</p>
								</div>
							</li>
						))}
					</ol>
				</div>
			</div>
		</section>
	);
}

function Listings() {
	const { data, error, loading, reload } = useResource(() => publicApi.organizations(12), []);

	return (
		<section className="bg-mist/60 py-20 sm:py-24" id="properties">
			<div className="mx-auto max-w-7xl px-5 sm:px-8">
				<div className="flex flex-wrap items-end justify-between gap-4">
					<div>
						<p className="text-xs font-bold tracking-[0.2em] text-sage uppercase">Stays</p>
						<h2 className="mt-3 font-display text-4xl font-semibold text-balance sm:text-5xl">
							Hostels taking applications
						</h2>
					</div>
					<ButtonLink to="/register" variant="secondary">
						Start an application
					</ButtonLink>
				</div>

				<div className="mt-10">
					{loading && !data ? <LoadingBlock label="Loading hostels" /> : null}
					{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
					{data && data.items.length === 0 ? (
						<EmptyState title="No hostels are listed yet">
							Check back soon, or contact the hostel you are interested in directly.
						</EmptyState>
					) : null}
					{data && data.items.length > 0 ? (
						<ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
							{data.items.map((organization) => (
								<OrganizationCard key={organization.id} organization={organization} />
							))}
						</ul>
					) : null}
				</div>
			</div>
		</section>
	);
}

function OrganizationCard({ organization }: { organization: PublicOrganization }) {
	const place = [organization.city, organization.region].filter(Boolean).join(", ");
	return (
		<li className="flex flex-col rounded-2xl border border-line bg-card p-6">
			<h3 className="font-display text-2xl font-semibold">{organization.name}</h3>
			{place ? <p className="mt-0.5 text-sm font-medium text-sage">{place}</p> : null}
			{organization.description ? (
				<p className="mt-3 line-clamp-3 text-sm leading-6 text-ink/70">{organization.description}</p>
			) : null}

			<ul className="mt-5 space-y-2.5">
				{organization.properties.length === 0 ? (
					<li className="text-sm text-ink/55">Properties coming soon.</li>
				) : (
					organization.properties.slice(0, 4).map((property) => (
						<li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" key={property.id}>
							<span className="font-semibold">{property.name}</span>
							<span className="text-ink/50">{property.city ?? ""}</span>
							<Badge tone="neutral">{genderLabel(property.accommodationGender)}</Badge>
							{property.foodIncluded ? <Badge tone="good">Meals included</Badge> : null}
						</li>
					))
				)}
			</ul>

			<div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-6 text-sm">
				<div className="text-ink/60">
					{organization.contactPhone ?? organization.contactEmail ?? "Contact via application"}
				</div>
				<Link className="font-semibold text-sage hover:underline" to={`/register?org=${organization.id}`}>
					Apply here →
				</Link>
			</div>
		</li>
	);
}

function ForOperators() {
	return (
		<section className="bg-ink py-20 text-white sm:py-24">
			<div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-2 lg:gap-20">
				<div>
					<p className="text-xs font-bold tracking-[0.2em] text-sun uppercase">For operators</p>
					<h2 className="mt-3 font-display text-4xl leading-tight font-semibold text-balance">
						Know your occupancy before the first coffee.
					</h2>
				</div>
				<div className="space-y-5 text-base leading-7 text-white/75">
					<p>
						Owners, admins and staff each get the right tools: approve applications, manage
						properties, rooms and beds, and assign stays without ever double-booking a bed.
					</p>
					<p>
						Residents see only their own profile, application and stay. Nothing else.
					</p>
					<div className="pt-2">
						<ButtonLink to="/login" variant="light">
							Open the workspace
						</ButtonLink>
					</div>
				</div>
			</div>
		</section>
	);
}
