import { useState, type FormEvent } from "react";
import { useAuth, useOrganizationId } from "../../auth/useAuth.ts";
import {
	Alert,
	Button,
	Card,
	ErrorState,
	LoadingBlock,
	SectionTitle,
	StatusBadge,
	TextField,
} from "../../components/ui/index.tsx";
import { errorMessage } from "../../lib/api.ts";
import { formatDate } from "../../lib/format.ts";
import { formatMoney } from "../../lib/money.ts";
import { saasApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { hasErrors, validateRequired, validateSlugCode, type Errors } from "../../lib/validation.ts";
import { useRealtimeRefresh } from "../../realtime/useRealtime.ts";

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
	const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
	return (
		<div>
			<div className="flex items-baseline justify-between text-sm">
				<span className="font-semibold">{label}</span>
				<span className="text-ink/65">
					{used} of {limit ?? "unlimited"}
				</span>
			</div>
			<div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink/8">
				<div
					className={`h-full rounded-full ${percent >= 100 ? "bg-clay" : percent >= 80 ? "bg-sun" : "bg-sage"}`}
					style={{ width: limit ? `${Math.max(percent, used > 0 ? 4 : 0)}%` : "0%" }}
				/>
			</div>
		</div>
	);
}

export function SubscriptionCard() {
	const organizationId = useOrganizationId();
	const { data, error, loading, reload } = useResource(
		() => saasApi.subscription(organizationId),
		[organizationId],
	);
	useRealtimeRefresh(reload, ["subscription.", "inventory."]);

	return (
		<Card className="mb-6">
			<SectionTitle>Plan and usage</SectionTitle>
			{loading && !data ? <LoadingBlock label="Loading plan" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
			{data ? (
				<div className="space-y-5">
					<div className="flex flex-wrap items-center gap-3">
						<p className="font-display text-2xl font-semibold">{data.planName}</p>
						<StatusBadge status={data.status} />
						{data.priceMinor > 0 ? (
							<span className="text-sm text-ink/65">{formatMoney(data.priceMinor, data.currency)} / month</span>
						) : null}
					</div>

					{data.status === "trialing" && data.trialEndsAt ? (
						<Alert tone="info">Your free trial ends on {formatDate(data.trialEndsAt)}.</Alert>
					) : null}
					{data.status === "expired" ? (
						<Alert tone="warning" title="Your plan has ended">
							You can keep managing existing residents and payments, but adding properties and beds is paused
							until your subscription is renewed.
						</Alert>
					) : null}
					{data.status === "cancelled" ? (
						<Alert tone="warning">This subscription was cancelled. Adding properties and beds is paused.</Alert>
					) : null}
					{data.status === "past_due" ? (
						<Alert tone="warning">Your payment is overdue. Please renew to avoid interruption.</Alert>
					) : null}
					{data.status === "active" && data.currentPeriodEnd ? (
						<p className="text-sm text-ink/65">Renews on {formatDate(data.currentPeriodEnd)}.</p>
					) : null}

					<div className="grid gap-5 sm:grid-cols-2">
						<UsageBar label="Hostels" limit={data.limits.maxProperties} used={data.usage.properties} />
						<UsageBar label="Beds" limit={data.limits.maxBeds} used={data.usage.beds} />
					</div>

					<p className="text-xs text-ink/55">
						To upgrade or renew, contact StayNest support with your organization name. Your plan is activated once
						payment is received.
					</p>
				</div>
			) : null}
		</Card>
	);
}

/** An owner starts another, separately managed hostel business on a fresh trial. */
export function NewBusinessCard() {
	const { refresh, setActiveOrganizationId } = useAuth();
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [slug, setSlug] = useState("");
	const [errors, setErrors] = useState<Errors<"name" | "slug">>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function submit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<"name" | "slug"> = {};
		const nameError = validateRequired(name, "Name");
		const slugError = validateSlugCode(slug, "Web name", 64);
		if (nameError) {
			next.name = nameError;
		}
		if (slugError) {
			next.slug = slugError;
		}
		setErrors(next);
		setFormError(null);
		if (hasErrors(next)) {
			return;
		}
		setBusy(true);
		try {
			const result = await saasApi.createOrganization(name.trim(), slug.trim().toLowerCase());
			await refresh();
			setActiveOrganizationId(result.organization.id);
			setOpen(false);
			setName("");
			setSlug("");
		} catch (caught) {
			setFormError(errorMessage(caught, "Unable to create the hostel business"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Card className="mt-6">
			<SectionTitle>Run another hostel business</SectionTitle>
			<p className="text-sm text-ink/65">
				Each hostel business has its own residents, payments, staff and subscription. Start another one from the
				same login and switch between them from the sidebar.
			</p>
			{!open ? (
				<Button className="mt-4" onClick={() => setOpen(true)} variant="secondary">
					Add a hostel business
				</Button>
			) : (
				<form className="mt-4 grid max-w-xl gap-4" noValidate onSubmit={submit}>
					{formError ? <Alert tone="error">{formError}</Alert> : null}
					<TextField
						error={errors.name}
						label="Business name"
						maxLength={120}
						onChange={(event) => setName(event.target.value)}
						required
						value={name}
					/>
					<TextField
						error={errors.slug}
						hint="Lowercase letters, numbers and hyphens. Must be unique."
						label="Web name"
						maxLength={64}
						onChange={(event) => setSlug(event.target.value)}
						required
						value={slug}
					/>
					<div className="flex gap-2">
						<Button loading={busy} type="submit">
							Create business
						</Button>
						<Button onClick={() => setOpen(false)} variant="ghost">
							Cancel
						</Button>
					</div>
				</form>
			)}
		</Card>
	);
}
