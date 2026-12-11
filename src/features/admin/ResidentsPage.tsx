import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { useOrganizationId } from "../../auth/useAuth.ts";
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
import { residentApi, stayApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { useRealtimeRefresh } from "../../realtime/useRealtime.ts";
import { hasErrors, validateMax, type Errors } from "../../lib/validation.ts";

const PAGE_SIZE = 25;

export function ResidentsPage() {
	const organizationId = useOrganizationId();
	const [input, setInput] = useState("");
	const [query, setQuery] = useState("");
	const [offset, setOffset] = useState(0);

	useEffect(() => {
		const handle = window.setTimeout(() => {
			setQuery(input.trim());
			setOffset(0);
		}, 300);
		return () => window.clearTimeout(handle);
	}, [input]);

	const { data, error, loading, reload } = useResource(
		() => residentApi.list(organizationId, { q: query || undefined, limit: PAGE_SIZE, offset }),
		[organizationId, query, offset],
	);
	useRealtimeRefresh(reload, ["application.", "stay."]);

	return (
		<>
			<PageHeader subtitle="Everyone approved as a resident of this organization." title="Residents" />

			<div className="mb-5 max-w-md">
				<TextField
					label="Search"
					onChange={(event) => setInput(event.target.value)}
					placeholder="Name or email"
					type="search"
					value={input}
				/>
			</div>

			{loading && !data ? <LoadingBlock label="Loading residents" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
			{data && data.items.length === 0 ? (
				<EmptyState title={query ? "No matches" : "No residents yet"}>
					{query
						? "Try a different name or email."
						: "Residents appear here after you approve their applications."}
				</EmptyState>
			) : null}

			{data && data.items.length > 0 ? (
				<>
					<div className="overflow-x-auto rounded-2xl border border-line bg-card">
						<table className="w-full min-w-[40rem] text-left text-sm">
							<thead className="border-b border-line bg-mist/50 text-xs tracking-wide text-ink/60 uppercase">
								<tr>
									<th className="px-4 py-3 font-semibold" scope="col">Resident</th>
									<th className="px-4 py-3 font-semibold" scope="col">Phone</th>
									<th className="px-4 py-3 font-semibold" scope="col">Current bed</th>
									<th className="px-4 py-3 font-semibold" scope="col">Status</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-line">
								{data.items.map((resident) => (
									<tr className="hover:bg-mist/30" key={resident.id}>
										<td className="px-4 py-3">
											<Link className="font-semibold hover:text-sage" to={`/admin/residents/${resident.id}`}>
												{resident.fullName}
											</Link>
											<div className="text-xs text-ink/55">{resident.email}</div>
										</td>
										<td className="px-4 py-3">{resident.phone ?? "—"}</td>
										<td className="px-4 py-3">
											{resident.activeStay ? (
												<>
													{resident.activeStay.propertyName}
													<div className="text-xs text-ink/55">
														{resident.activeStay.roomName} · {resident.activeStay.bedLabel.toUpperCase()}
													</div>
												</>
											) : (
												<span className="text-ink/45">Unassigned</span>
											)}
										</td>
										<td className="px-4 py-3">
											<StatusBadge status={resident.membershipStatus} />
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

					<div className="mt-5 flex items-center justify-between text-sm">
						<Button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} size="sm" variant="secondary">
							Previous
						</Button>
						<span className="text-ink/55">
							Showing {offset + 1}–{offset + data.items.length}
						</span>
						<Button disabled={data.items.length < PAGE_SIZE} onClick={() => setOffset(offset + PAGE_SIZE)} size="sm" variant="secondary">
							Next
						</Button>
					</div>
				</>
			) : null}
		</>
	);
}

type FieldName = "phone" | "emergencyContactName" | "emergencyContactPhone";

export function ResidentDetailPage() {
	const organizationId = useOrganizationId();
	const { residentId = "" } = useParams();

	const resident = useResource(() => residentApi.get(organizationId, residentId), [organizationId, residentId]);
	const stays = useResource(
		() => stayApi.list(organizationId, { residentProfileId: residentId, limit: 50 }),
		[organizationId, residentId],
	);

	const [phone, setPhone] = useState("");
	const [emergencyName, setEmergencyName] = useState("");
	const [emergencyPhone, setEmergencyPhone] = useState("");
	const [errors, setErrors] = useState<Errors<FieldName>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (resident.data) {
			setPhone(resident.data.phone ?? "");
			setEmergencyName(resident.data.emergencyContactName ?? "");
			setEmergencyPhone(resident.data.emergencyContactPhone ?? "");
		}
	}, [resident.data]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<FieldName> = {};
		const checks: Array<[FieldName, string | undefined]> = [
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
			await residentApi.update(organizationId, residentId, {
				phone: emptyToNull(phone),
				emergencyContactName: emptyToNull(emergencyName),
				emergencyContactPhone: emptyToNull(emergencyPhone),
			});
			setSaved(true);
			resident.reload();
		} catch (caught) {
			const fields = fieldErrorsOf(caught);
			setErrors({
				phone: fields.phone,
				emergencyContactName: fields.emergencyContactName,
				emergencyContactPhone: fields.emergencyContactPhone,
			});
			setFormError(errorMessage(caught, "Unable to save resident"));
		} finally {
			setSaving(false);
		}
	}

	if (resident.loading && !resident.data) {
		return <LoadingBlock label="Loading resident" />;
	}
	if (resident.error && !resident.data) {
		return <ErrorState error={resident.error} onRetry={resident.reload} />;
	}
	if (!resident.data) {
		return null;
	}
	const data = resident.data;

	return (
		<>
			<p className="mb-3 text-sm">
				<Link className="font-semibold text-sage hover:underline" to="/admin/residents">
					← All residents
				</Link>
			</p>
			<PageHeader
				actions={<ButtonLink to={`/admin/stays?resident=${data.id}`}>Assign a stay</ButtonLink>}
				subtitle={data.email}
				title={data.fullName}
			/>

			<div className="grid gap-6 lg:grid-cols-2">
				<Card>
					<SectionTitle>Current stay</SectionTitle>
					{data.activeStay ? (
						<DefinitionList
							items={[
								["Property", data.activeStay.propertyName],
								["Room", data.activeStay.roomName],
								["Bed", data.activeStay.bedLabel.toUpperCase()],
								["Since", formatDate(data.activeStay.startDate)],
							]}
						/>
					) : (
						<p className="text-sm text-ink/60">No active stay.</p>
					)}
					<p className="mt-5 text-xs text-ink/55">
						Membership <StatusBadge status={data.membershipStatus} /> · Joined {formatDate(data.createdAt)}
					</p>
				</Card>

				<Card>
					<SectionTitle>Contact details</SectionTitle>
					<form className="grid gap-4" noValidate onSubmit={handleSubmit}>
						{saved ? <Alert tone="success">Saved.</Alert> : null}
						{formError ? <Alert tone="error">{formError}</Alert> : null}
						<TextField error={errors.phone} label="Phone" maxLength={32} onChange={(e) => setPhone(e.target.value)} type="tel" value={phone} />
						<TextField error={errors.emergencyContactName} label="Emergency contact name" maxLength={120} onChange={(e) => setEmergencyName(e.target.value)} value={emergencyName} />
						<TextField error={errors.emergencyContactPhone} label="Emergency contact phone" maxLength={32} onChange={(e) => setEmergencyPhone(e.target.value)} type="tel" value={emergencyPhone} />
						<div>
							<Button loading={saving} type="submit">
								Save changes
							</Button>
						</div>
					</form>
				</Card>
			</div>

			<section className="mt-8">
				<SectionTitle>Stay history</SectionTitle>
				{stays.loading && !stays.data ? <LoadingBlock label="Loading stays" /> : null}
				{stays.error && !stays.data ? <ErrorState error={stays.error} onRetry={stays.reload} /> : null}
				{stays.data && stays.data.items.length === 0 ? (
					<EmptyState title="No stays recorded" />
				) : null}
				{stays.data && stays.data.items.length > 0 ? (
					<ul className="space-y-3">
						{stays.data.items.map((stay) => (
							<li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 text-sm" key={stay.id}>
								<div>
									<p className="font-semibold">
										{stay.propertyName} <span className="text-ink/50">·</span> {stay.roomName}{" "}
										<Badge>{stay.bedLabel.toUpperCase()}</Badge>
									</p>
									<p className="text-xs text-ink/55">
										{formatDate(stay.startDate)} → {stay.endDate ? formatDate(stay.endDate) : "ongoing"}
									</p>
								</div>
								<StatusBadge status={stay.status} />
							</li>
						))}
					</ul>
				) : null}
			</section>
		</>
	);
}
