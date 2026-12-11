import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { StayResponse } from "../../../shared/types/stays.ts";
import { useAuth, useOrganizationId } from "../../auth/useAuth.ts";
import { ApplicationList } from "../../components/ApplicationList.tsx";
import { ChangePasswordCard } from "../../components/ChangePasswordCard.tsx";
import {
	Alert,
	Badge,
	Button,
	ButtonLink,
	Card,
	DefinitionList,
	EmptyState,
	ErrorState,
	LoadingBlock,
	PageHeader,
	SectionTitle,
	StatusBadge,
	TextField,
} from "../../components/ui/index.tsx";
import { errorMessage, fieldErrorsOf } from "../../lib/api.ts";
import { emptyToNull, formatDate } from "../../lib/format.ts";
import { formatMoney } from "../../lib/money.ts";
import { organizationApi, paymentApi, residentApi, stayApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { useRealtimeRefresh } from "../../realtime/useRealtime.ts";
import { hasErrors, validateMax, type Errors } from "../../lib/validation.ts";

function StayCard({ stay, highlight }: { stay: StayResponse; highlight?: boolean }) {
	return (
		<Card className={highlight ? "border-sage/40 bg-white" : ""} as="article">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<p className="font-display text-2xl font-semibold">{stay.propertyName}</p>
					<p className="text-sm text-ink/60">
						Room {stay.roomName} · Bed {stay.bedLabel.toUpperCase()}
					</p>
				</div>
				<StatusBadge status={stay.status} />
			</div>
			<div className="mt-5">
				<DefinitionList
					items={[
						["Start date", formatDate(stay.startDate)],
						["End date", stay.endDate ? formatDate(stay.endDate) : "Open-ended"],
					]}
				/>
			</div>
		</Card>
	);
}

export function ResidentDashboardPage() {
	const organizationId = useOrganizationId();
	const { user, activeMembership } = useAuth();
	const { data, error, loading, reload } = useResource(
		() => organizationApi.residentDashboard(organizationId),
		[organizationId],
	);
	const payments = useResource(() => paymentApi.mine(organizationId), [organizationId]);
	useRealtimeRefresh(() => {
		reload();
		payments.reload();
	}, ["application.", "stay.", "payment."]);
	const dueItems = (payments.data?.items ?? []).filter(
		(payment) => payment.status === "pending" || payment.status === "submitted",
	);
	const pendingItems = dueItems.filter((payment) => payment.status === "pending");
	const dueTotal = pendingItems.reduce((sum, payment) => sum + payment.amountMinor, 0);

	return (
		<>
			<PageHeader
				subtitle={activeMembership?.organizationName}
				title={`Welcome, ${user?.fullName.split(" ")[0] ?? "resident"}`}
			/>
			{loading && !data ? <LoadingBlock label="Loading your home" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
			{data ? (
				<div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
					<div className="space-y-6">
						<section>
							<SectionTitle>Current stay</SectionTitle>
							{data.activeStay ? (
								<StayCard highlight stay={data.activeStay} />
							) : data.nextPlannedStay ? (
								<>
									<Alert className="mb-4" tone="info">
										Your stay is planned and starts {formatDate(data.nextPlannedStay.startDate)}.
									</Alert>
									<StayCard stay={data.nextPlannedStay} />
								</>
							) : (
								<EmptyState title="No bed assigned yet">
									The property team will assign your room and bed. You’ll see it here as soon as they do.
								</EmptyState>
							)}
						</section>

						{data.property ? (
							<Card>
								<SectionTitle>Your property</SectionTitle>
								<DefinitionList
									items={[
										["Name", data.property.name],
										["Meals", data.property.foodIncluded ? <Badge tone="good">Included</Badge> : "Not included"],
										["Contact phone", data.property.contactPhone ?? "Not provided"],
									]}
								/>
							</Card>
						) : null}
					</div>

					<div className="space-y-6">
						<Card>
							<SectionTitle action={<Link className="text-sm font-semibold text-sage hover:underline" to="/resident/payments">View all</Link>}>
								Payments
							</SectionTitle>
							{pendingItems.length > 0 ? (
								<div className="space-y-1 text-sm">
									<p className="font-display text-2xl font-semibold">{formatMoney(dueTotal)}</p>
									<p className="text-ink/65">
										due across {pendingItems.length} charge{pendingItems.length === 1 ? "" : "s"}
										{pendingItems.some((payment) => payment.overdue) ? " (some overdue)" : ""}
									</p>
								</div>
							) : dueItems.length > 0 ? (
								<p className="text-sm text-ink/65">Waiting for the hostel to confirm your payment.</p>
							) : (
								<p className="text-sm text-ink/60">You’re all paid up.</p>
							)}
						</Card>
						<Card>
							<SectionTitle action={<Link className="text-sm font-semibold text-sage hover:underline" to="/resident/application">Details</Link>}>
								Application
							</SectionTitle>
							{data.latestApplication ? (
								<div className="space-y-2 text-sm">
									<StatusBadge status={data.latestApplication.status} />
									<p className="text-ink/65">Submitted {formatDate(data.latestApplication.submittedAt)}</p>
								</div>
							) : (
								<p className="text-sm text-ink/60">No application on file.</p>
							)}
						</Card>
						<Card>
							<SectionTitle action={<Link className="text-sm font-semibold text-sage hover:underline" to="/resident/profile">Edit</Link>}>
								Contact details
							</SectionTitle>
							{data.profile ? (
								<DefinitionList
									items={[
										["Phone", data.profile.phone ?? "Not set"],
										["Emergency contact", data.profile.emergencyContactName ?? "Not set"],
									]}
								/>
							) : (
								<p className="text-sm text-ink/60">Your resident profile isn’t available yet.</p>
							)}
						</Card>
					</div>
				</div>
			) : null}
		</>
	);
}

export function ResidentStayPage() {
	const organizationId = useOrganizationId();
	const stays = useResource(() => stayApi.mine(organizationId), [organizationId]);
	const dashboard = useResource(() => organizationApi.residentDashboard(organizationId), [organizationId]);
	useRealtimeRefresh(() => {
		stays.reload();
		dashboard.reload();
	}, ["stay."]);

	const items = stays.data?.items ?? [];
	const current = items.filter((stay) => stay.status === "active" || stay.status === "planned");
	const past = items.filter((stay) => stay.status === "completed" || stay.status === "cancelled");

	return (
		<>
			<PageHeader subtitle="Your room, bed and property details." title="My stay" />
			{stays.loading && !stays.data ? <LoadingBlock label="Loading your stays" /> : null}
			{stays.error && !stays.data ? <ErrorState error={stays.error} onRetry={stays.reload} /> : null}
			{stays.data && items.length === 0 ? (
				<EmptyState title="No stays yet">
					Once the property team assigns you a bed, it will appear here.
				</EmptyState>
			) : null}

			{current.length > 0 ? (
				<section className="space-y-4">
					<SectionTitle>Current and upcoming</SectionTitle>
					{current.map((stay) => (
						<StayCard highlight={stay.status === "active"} key={stay.id} stay={stay} />
					))}
				</section>
			) : null}

			{dashboard.data?.property ? (
				<Card className="mt-6">
					<SectionTitle>Property information</SectionTitle>
					<DefinitionList
						items={[
							["Property", dashboard.data.property.name],
							["Meals", dashboard.data.property.foodIncluded ? "Included" : "Not included"],
							["Contact phone", dashboard.data.property.contactPhone ?? "Not provided"],
						]}
					/>
				</Card>
			) : null}

			{past.length > 0 ? (
				<section className="mt-8 space-y-4">
					<SectionTitle>History</SectionTitle>
					{past.map((stay) => (
						<StayCard key={stay.id} stay={stay} />
					))}
				</section>
			) : null}
		</>
	);
}

export function ResidentApplicationPage() {
	const organizationId = useOrganizationId();
	const { activeMembership } = useAuth();
	const { data, error, loading, reload } = useResource(
		() => residentApi.myApplications(organizationId),
		[organizationId],
	);
	useRealtimeRefresh(reload, ["application."]);

	return (
		<>
			<PageHeader subtitle="The history of your application with this hostel." title="Application status" />
			{loading && !data ? <LoadingBlock label="Loading your application" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
			{data && data.items.length === 0 ? (
				<EmptyState title="No application found" />
			) : null}
			{data && data.items.length > 0 ? (
				<ApplicationList items={data.items} organizationName={activeMembership?.organizationName} />
			) : null}
		</>
	);
}

type ProfileField = "phone" | "emergencyContactName" | "emergencyContactPhone";

export function ResidentProfilePage() {
	const organizationId = useOrganizationId();
	const { user } = useAuth();
	const { data, error, loading, reload } = useResource(() => residentApi.me(organizationId), [organizationId]);

	const [phone, setPhone] = useState("");
	const [emergencyName, setEmergencyName] = useState("");
	const [emergencyPhone, setEmergencyPhone] = useState("");
	const [errors, setErrors] = useState<Errors<ProfileField>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (data) {
			setPhone(data.phone ?? "");
			setEmergencyName(data.emergencyContactName ?? "");
			setEmergencyPhone(data.emergencyContactPhone ?? "");
		}
	}, [data]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<ProfileField> = {};
		const checks: Array<[ProfileField, string | undefined]> = [
			["phone", validateMax(phone, "Phone", 32)],
			["emergencyContactName", validateMax(emergencyName, "Name", 120)],
			["emergencyContactPhone", validateMax(emergencyPhone, "Phone", 32)],
		];
		for (const [key, message] of checks) {
			if (message) {
				next[key] = message;
			}
		}
		setErrors(next);
		setFormError(null);
		setSaved(false);
		if (hasErrors(next)) {
			return;
		}
		setSaving(true);
		try {
			await residentApi.updateMe(organizationId, {
				phone: emptyToNull(phone),
				emergencyContactName: emptyToNull(emergencyName),
				emergencyContactPhone: emptyToNull(emergencyPhone),
			});
			setSaved(true);
			reload();
		} catch (caught) {
			const fields = fieldErrorsOf(caught);
			setErrors({
				phone: fields.phone,
				emergencyContactName: fields.emergencyContactName,
				emergencyContactPhone: fields.emergencyContactPhone,
			});
			setFormError(errorMessage(caught, "Unable to save your profile"));
		} finally {
			setSaving(false);
		}
	}

	return (
		<>
			<PageHeader subtitle="Keep your contact details current so the team can reach you." title="Profile & security" />
			{loading && !data ? <LoadingBlock label="Loading your profile" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
			{data ? (
				<div className="space-y-6">
					<Card>
						<SectionTitle>Contact details</SectionTitle>
						<div className="mb-6">
							<DefinitionList
								items={[
									["Name", user?.fullName],
									["Email", data.email],
								]}
							/>
						</div>
						<form className="grid max-w-xl gap-4" noValidate onSubmit={handleSubmit}>
							{saved ? <Alert tone="success">Profile saved.</Alert> : null}
							{formError ? <Alert tone="error">{formError}</Alert> : null}
							<TextField
								autoComplete="tel"
								error={errors.phone}
								label="Phone"
								maxLength={32}
								onChange={(event) => setPhone(event.target.value)}
								type="tel"
								value={phone}
							/>
							<TextField
								error={errors.emergencyContactName}
								label="Emergency contact name"
								maxLength={120}
								onChange={(event) => setEmergencyName(event.target.value)}
								value={emergencyName}
							/>
							<TextField
								error={errors.emergencyContactPhone}
								label="Emergency contact phone"
								maxLength={32}
								onChange={(event) => setEmergencyPhone(event.target.value)}
								type="tel"
								value={emergencyPhone}
							/>
							<div>
								<Button loading={saving} type="submit">
									Save changes
								</Button>
							</div>
						</form>
					</Card>
					<ChangePasswordCard />
					<div>
						<ButtonLink to="/resident" variant="secondary">
							Back to home
						</ButtonLink>
					</div>
				</div>
			) : null}
		</>
	);
}
