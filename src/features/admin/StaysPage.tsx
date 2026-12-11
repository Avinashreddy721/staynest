import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import type { StayResponse, StayStatus } from "../../../shared/types/stays.ts";
import { useOrganizationId } from "../../auth/useAuth.ts";
import {
	Alert,
	Button,
	Card,
	ConfirmDialog,
	EmptyState,
	ErrorState,
	LoadingBlock,
	Modal,
	PageHeader,
	SectionTitle,
	SelectField,
	StatusBadge,
	TextField,
} from "../../components/ui/index.tsx";
import { errorMessage, fieldErrorsOf } from "../../lib/api.ts";
import { formatDate, todayInputValue } from "../../lib/format.ts";
import { inventoryApi, residentApi, stayApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { useRealtimeRefresh } from "../../realtime/useRealtime.ts";
import { hasErrors, validateIsoDate, type Errors } from "../../lib/validation.ts";

const PAGE_SIZE = 25;

type AssignField = "residentProfileId" | "propertyId" | "bedId" | "startDate";

function AssignStayCard({ onCreated }: { onCreated: (message: string) => void }) {
	const organizationId = useOrganizationId();
	const [searchParams] = useSearchParams();

	const residents = useResource(
		() => residentApi.list(organizationId, { limit: 100 }),
		[organizationId],
	);
	const properties = useResource(
		() => inventoryApi.listProperties(organizationId, "active"),
		[organizationId],
	);

	const [residentId, setResidentId] = useState(searchParams.get("resident") ?? "");
	const [propertyId, setPropertyId] = useState("");
	const [bedId, setBedId] = useState("");
	const [startDate, setStartDate] = useState(todayInputValue());
	const [activate, setActivate] = useState<"active" | "planned">("active");
	const [errors, setErrors] = useState<Errors<AssignField>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const beds = useResource(
		() =>
			propertyId
				? inventoryApi.searchBeds(organizationId, { propertyId, status: "available", limit: 100 })
				: Promise.resolve(null),
		[organizationId, propertyId],
	);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<AssignField> = {};
		const checks: Array<[AssignField, string | undefined]> = [
			["residentProfileId", residentId ? undefined : "Choose a resident"],
			["propertyId", propertyId ? undefined : "Choose a property"],
			["bedId", bedId ? undefined : "Choose an available bed"],
			["startDate", validateIsoDate(startDate, "Start date")],
		];
		for (const [key, message] of checks) {
			if (message) {
				next[key] = message;
			}
		}
		setErrors(next);
		setFormError(null);
		if (hasErrors(next)) {
			return;
		}
		setSaving(true);
		try {
			const stay = await stayApi.create(organizationId, {
				residentProfileId: residentId,
				bedId,
				startDate,
				status: activate,
			});
			onCreated(
				`${stay.residentName} is now ${stay.status === "active" ? "staying in" : "planned for"} ${stay.roomName} · ${stay.bedLabel.toUpperCase()}.`,
			);
			setBedId("");
			beds.reload();
		} catch (caught) {
			const fields = fieldErrorsOf(caught);
			setErrors({
				residentProfileId: fields.residentProfileId,
				bedId: fields.bedId,
				startDate: fields.startDate,
			});
			setFormError(errorMessage(caught, "Unable to assign stay"));
		} finally {
			setSaving(false);
		}
	}

	const loadingLists = (residents.loading && !residents.data) || (properties.loading && !properties.data);
	const listError = residents.error ?? properties.error;

	return (
		<Card>
			<SectionTitle>Assign a stay</SectionTitle>
			{loadingLists ? <LoadingBlock label="Loading residents and properties" /> : null}
			{listError && !loadingLists ? (
				<ErrorState
					error={listError}
					onRetry={() => {
						residents.reload();
						properties.reload();
					}}
				/>
			) : null}

			{!loadingLists && !listError ? (
				residents.data?.items.length === 0 ? (
					<p className="text-sm text-ink/65">
						There are no residents yet. <Link className="font-semibold text-sage underline" to="/admin/applications">Approve an application</Link> first.
					</p>
				) : properties.data?.items.length === 0 ? (
					<p className="text-sm text-ink/65">
						There are no active properties. <Link className="font-semibold text-sage underline" to="/admin/properties">Create one</Link> first.
					</p>
				) : (
					<form className="grid gap-4 md:grid-cols-2" noValidate onSubmit={handleSubmit}>
						{formError ? <Alert className="md:col-span-2" tone="error">{formError}</Alert> : null}
						<SelectField
							error={errors.residentProfileId}
							label="Resident"
							onChange={(event) => setResidentId(event.target.value)}
							required
							value={residentId}
						>
							<option value="">Select a resident…</option>
							{residents.data?.items.map((resident) => (
								<option key={resident.id} value={resident.id}>
									{resident.fullName} · {resident.email}
									{resident.activeStay ? " (has active stay)" : ""}
								</option>
							))}
						</SelectField>
						<SelectField
							error={errors.propertyId}
							label="Property"
							onChange={(event) => {
								setPropertyId(event.target.value);
								setBedId("");
							}}
							required
							value={propertyId}
						>
							<option value="">Select a property…</option>
							{properties.data?.items.map((property) => (
								<option key={property.id} value={property.id}>
									{property.name}
								</option>
							))}
						</SelectField>
						<SelectField
							disabled={!propertyId || beds.loading}
							error={errors.bedId}
							hint={
								propertyId && beds.data && beds.data.items.length === 0
									? "No available beds in this property."
									: beds.error
										? errorMessage(beds.error)
										: undefined
							}
							label="Available bed"
							onChange={(event) => setBedId(event.target.value)}
							required
							value={bedId}
						>
							<option value="">{propertyId ? (beds.loading ? "Loading beds…" : "Select a bed…") : "Choose a property first"}</option>
							{beds.data?.items.map((bed) => (
								<option key={bed.id} value={bed.id}>
									{bed.roomName} · {bed.label.toUpperCase()}
								</option>
							))}
						</SelectField>
						<TextField
							error={errors.startDate}
							label="Start date"
							onChange={(event) => setStartDate(event.target.value)}
							required
							type="date"
							value={startDate}
						/>
						<SelectField
							label="Start as"
							onChange={(event) => setActivate(event.target.value as "active" | "planned")}
							value={activate}
							wrapperClassName="md:col-span-2 md:max-w-xs"
						>
							<option value="active">Active now (occupies the bed)</option>
							<option value="planned">Planned (activate later)</option>
						</SelectField>
						<div className="md:col-span-2">
							<Button loading={saving} type="submit">
								Assign stay
							</Button>
						</div>
					</form>
				)
			) : null}
		</Card>
	);
}

export function StaysPage() {
	const organizationId = useOrganizationId();
	const [status, setStatus] = useState<"" | StayStatus>("");
	const [offset, setOffset] = useState(0);
	const [notice, setNotice] = useState<string | null>(null);

	const { data, error, loading, reload } = useResource(
		() => stayApi.list(organizationId, { status: status || undefined, limit: PAGE_SIZE, offset }),
		[organizationId, status, offset],
	);
	useRealtimeRefresh(reload, ["stay."]);

	const [completing, setCompleting] = useState<StayResponse | null>(null);
	const [endDate, setEndDate] = useState(todayInputValue());
	const [cancelling, setCancelling] = useState<StayResponse | null>(null);
	const [busy, setBusy] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	const [activatingId, setActivatingId] = useState<string | null>(null);

	async function activate(stay: StayResponse) {
		setActionError(null);
		setActivatingId(stay.id);
		try {
			await stayApi.activate(organizationId, stay.id);
			setNotice(`${stay.residentName}’s stay is now active.`);
			reload();
		} catch (caught) {
			setActionError(errorMessage(caught, "Unable to activate stay"));
		} finally {
			setActivatingId(null);
		}
	}

	async function complete() {
		if (!completing) {
			return;
		}
		if (!endDate) {
			setDialogError("Choose an end date");
			return;
		}
		setBusy(true);
		setDialogError(null);
		try {
			await stayApi.complete(organizationId, completing.id, endDate);
			setNotice(`${completing.residentName}’s stay was completed and the bed is free again.`);
			setCompleting(null);
			reload();
		} catch (caught) {
			setDialogError(errorMessage(caught, "Unable to complete stay"));
		} finally {
			setBusy(false);
		}
	}

	async function cancel() {
		if (!cancelling) {
			return;
		}
		setBusy(true);
		setDialogError(null);
		try {
			await stayApi.cancel(organizationId, cancelling.id);
			setNotice(`${cancelling.residentName}’s planned stay was cancelled.`);
			setCancelling(null);
			reload();
		} catch (caught) {
			setDialogError(errorMessage(caught, "Unable to cancel stay"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<>
			<PageHeader subtitle="Assign residents to beds and manage their stays." title="Stays" />

			{notice ? <Alert className="mb-5" tone="success">{notice}</Alert> : null}

			<AssignStayCard
				onCreated={(message) => {
					setNotice(message);
					setOffset(0);
					reload();
				}}
			/>

			<section className="mt-10">
				<SectionTitle>All stays</SectionTitle>
				<div className="mb-5 w-48">
					<SelectField
						label="Status"
						onChange={(event) => {
							setStatus(event.target.value as "" | StayStatus);
							setOffset(0);
						}}
						value={status}
					>
						<option value="">All</option>
						<option value="active">Active</option>
						<option value="planned">Planned</option>
						<option value="completed">Completed</option>
						<option value="cancelled">Cancelled</option>
					</SelectField>
				</div>

				{actionError ? <Alert className="mb-4" tone="error">{actionError}</Alert> : null}
				{loading && !data ? <LoadingBlock label="Loading stays" /> : null}
				{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
				{data && data.items.length === 0 ? (
					<EmptyState title="No stays found">Assigned stays will be listed here.</EmptyState>
				) : null}

				{data && data.items.length > 0 ? (
					<>
						<ul className="space-y-3">
							{data.items.map((stay) => (
								<li className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-card p-4 sm:p-5" key={stay.id}>
									<div className="min-w-0">
										<div className="flex flex-wrap items-center gap-2">
											<Link className="font-display text-lg font-semibold hover:text-sage" to={`/admin/residents/${stay.residentProfileId}`}>
												{stay.residentName}
											</Link>
											<StatusBadge status={stay.status} />
										</div>
										<p className="mt-0.5 text-sm text-ink/65">
											{stay.propertyName} · {stay.roomName} · Bed {stay.bedLabel.toUpperCase()}
										</p>
										<p className="mt-0.5 text-xs text-ink/55">
											{formatDate(stay.startDate)} → {stay.endDate ? formatDate(stay.endDate) : "ongoing"}
										</p>
									</div>
									<div className="flex gap-2">
										{stay.status === "planned" ? (
											<>
												<Button loading={activatingId === stay.id} onClick={() => activate(stay)} size="sm">
													Activate
												</Button>
												<Button
													onClick={() => {
														setDialogError(null);
														setCancelling(stay);
													}}
													size="sm"
													variant="secondary"
												>
													Cancel
												</Button>
											</>
										) : null}
										{stay.status === "active" ? (
											<Button
												onClick={() => {
													setDialogError(null);
													setEndDate(todayInputValue());
													setCompleting(stay);
												}}
												size="sm"
												variant="secondary"
											>
												Complete
											</Button>
										) : null}
									</div>
								</li>
							))}
						</ul>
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
			</section>

			<Modal
				footer={
					<>
						<Button disabled={busy} onClick={() => setCompleting(null)} variant="secondary">
							Keep active
						</Button>
						<Button loading={busy} onClick={complete}>
							Complete stay
						</Button>
					</>
				}
				onClose={busy ? () => undefined : () => setCompleting(null)}
				open={completing !== null}
				title="Complete this stay?"
			>
				<div className="space-y-4 text-sm">
					<p>
						<strong>{completing?.residentName}</strong> will leave bed{" "}
						<strong>{completing?.bedLabel.toUpperCase()}</strong> and it becomes available again.
					</p>
					<TextField
						label="End date"
						onChange={(event) => setEndDate(event.target.value)}
						type="date"
						value={endDate}
					/>
					{dialogError ? <Alert tone="error">{dialogError}</Alert> : null}
				</div>
			</Modal>

			<ConfirmDialog
				busy={busy}
				confirmLabel="Cancel stay"
				error={dialogError}
				onCancel={() => setCancelling(null)}
				onConfirm={cancel}
				open={cancelling !== null}
				title="Cancel this planned stay?"
			>
				<p>
					<strong>{cancelling?.residentName}</strong>’s planned stay in {cancelling?.roomName} ·{" "}
					{cancelling?.bedLabel.toUpperCase()} will be cancelled.
				</p>
			</ConfirmDialog>
		</>
	);
}
