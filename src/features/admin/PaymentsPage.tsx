import { useState, type FormEvent } from "react";
import type {
	PaymentKind,
	PaymentMethod,
	PaymentResponse,
	PaymentStatus,
} from "../../../shared/types/payments.ts";
import { useAuth, useOrganizationId } from "../../auth/useAuth.ts";
import {
	Alert,
	Badge,
	Button,
	Card,
	EmptyState,
	ErrorState,
	LoadingBlock,
	Modal,
	PageHeader,
	SelectField,
	StatusBadge,
	TextAreaField,
	TextField,
} from "../../components/ui/index.tsx";
import { errorMessage } from "../../lib/api.ts";
import { formatDate, formatDateTime, humanize, todayInputValue } from "../../lib/format.ts";
import { currentPeriod, formatMoney, rupeesToMinor } from "../../lib/money.ts";
import { paymentApi, residentApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { useRealtimeRefresh } from "../../realtime/useRealtime.ts";

const PAGE_SIZE = 25;

const METHODS: Array<{ value: PaymentMethod; label: string }> = [
	{ value: "cash", label: "Cash" },
	{ value: "upi", label: "UPI" },
	{ value: "bank_transfer", label: "Bank transfer" },
	{ value: "card", label: "Card" },
	{ value: "online", label: "Other online" },
];

const KINDS: Array<{ value: PaymentKind; label: string }> = [
	{ value: "rent", label: "Rent" },
	{ value: "security_deposit", label: "Security deposit" },
	{ value: "booking", label: "Booking amount" },
	{ value: "other", label: "Other" },
];

function SummaryCard({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "warn" | "bad" }) {
	return (
		<Card as="div" className="p-4 sm:p-5">
			<p className="text-xs font-semibold tracking-wide text-ink/50 uppercase">{label}</p>
			<p
				className={`mt-1 font-display text-2xl font-semibold ${tone === "bad" ? "text-clay" : tone === "warn" ? "text-[#8a6a10]" : ""}`}
			>
				{value}
			</p>
			{hint ? <p className="mt-0.5 text-xs text-ink/55">{hint}</p> : null}
		</Card>
	);
}

export function PaymentsPage() {
	const organizationId = useOrganizationId();
	const { isManager } = useAuth();
	const [status, setStatus] = useState<"" | PaymentStatus>("submitted");
	const [kind, setKind] = useState<"" | PaymentKind>("");
	const [overdueOnly, setOverdueOnly] = useState(false);
	const [offset, setOffset] = useState(0);
	const [notice, setNotice] = useState<string | null>(null);

	const summary = useResource(() => paymentApi.summary(organizationId), [organizationId]);
	const list = useResource(
		() =>
			paymentApi.list(organizationId, {
				status: status || undefined,
				kind: kind || undefined,
				overdue: overdueOnly,
				limit: PAGE_SIZE,
				offset,
			}),
		[organizationId, status, kind, overdueOnly, offset],
	);

	function reloadAll() {
		summary.reload();
		list.reload();
	}
	useRealtimeRefresh(reloadAll, ["payment.", "stay."]);

	const [recording, setRecording] = useState<PaymentResponse | null>(null);
	const [recordMethod, setRecordMethod] = useState<PaymentMethod>("cash");
	const [recordReference, setRecordReference] = useState("");
	const [rejecting, setRejecting] = useState<PaymentResponse | null>(null);
	const [rejectNote, setRejectNote] = useState("");
	const [voiding, setVoiding] = useState<PaymentResponse | null>(null);
	const [voidReason, setVoidReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);

	const [creating, setCreating] = useState(false);
	const [generating, setGenerating] = useState(false);

	async function run(action: () => Promise<unknown>, success: string, close: () => void) {
		setBusy(true);
		setDialogError(null);
		try {
			await action();
			setNotice(success);
			close();
			reloadAll();
		} catch (caught) {
			setDialogError(errorMessage(caught, "That didn’t work. Try again."));
		} finally {
			setBusy(false);
		}
	}

	function openRecord(payment: PaymentResponse) {
		setDialogError(null);
		setRecordMethod(payment.method ?? "cash");
		setRecordReference(payment.reference ?? "");
		setRecording(payment);
	}

	const stats = summary.data;

	return (
		<>
			<PageHeader
				actions={
					<>
						<Button onClick={() => setGenerating(true)} variant="secondary">
							Generate monthly rent
						</Button>
						<Button
							onClick={() => {
								setDialogError(null);
								setCreating(true);
							}}
						>
							New charge
						</Button>
					</>
				}
				subtitle="Charges, cash received at the desk, and online payments residents say they made. Confirm each online claim once you see the money."
				title="Payments"
			/>

			{notice ? (
				<Alert className="mb-5" tone="success">
					{notice}
				</Alert>
			) : null}

			{stats ? (
				<div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
					<SummaryCard
						hint={`${stats.submittedCount} claim${stats.submittedCount === 1 ? "" : "s"}`}
						label="Waiting for your confirmation"
						tone={stats.submittedCount > 0 ? "warn" : undefined}
						value={formatMoney(stats.submittedMinor, stats.currency)}
					/>
					<SummaryCard
						hint={`${stats.pendingCount} charge${stats.pendingCount === 1 ? "" : "s"}`}
						label="Pending"
						value={formatMoney(stats.pendingMinor, stats.currency)}
					/>
					<SummaryCard
						hint={`${stats.overdueCount} overdue`}
						label="Overdue"
						tone={stats.overdueCount > 0 ? "bad" : undefined}
						value={formatMoney(stats.overdueMinor, stats.currency)}
					/>
					<SummaryCard
						label="Collected this month"
						value={formatMoney(stats.collectedThisMonthMinor, stats.currency)}
					/>
				</div>
			) : null}

			<div className="mb-5 flex flex-wrap items-end gap-4">
				<div className="w-44">
					<SelectField
						label="Status"
						onChange={(event) => {
							setStatus(event.target.value as "" | PaymentStatus);
							setOffset(0);
						}}
						value={status}
					>
						<option value="submitted">Needs confirmation</option>
						<option value="pending">Pending</option>
						<option value="paid">Paid</option>
						<option value="void">Void</option>
						<option value="">All</option>
					</SelectField>
				</div>
				<div className="w-44">
					<SelectField
						label="Type"
						onChange={(event) => {
							setKind(event.target.value as "" | PaymentKind);
							setOffset(0);
						}}
						value={kind}
					>
						<option value="">All types</option>
						{KINDS.map((item) => (
							<option key={item.value} value={item.value}>
								{item.label}
							</option>
						))}
					</SelectField>
				</div>
				<label className="flex items-center gap-2 pb-2.5 text-sm font-semibold">
					<input
						checked={overdueOnly}
						className="size-4 accent-[#11705f]"
						onChange={(event) => {
							setOverdueOnly(event.target.checked);
							setOffset(0);
						}}
						type="checkbox"
					/>
					Overdue only
				</label>
			</div>

			{list.loading && !list.data ? <LoadingBlock label="Loading payments" /> : null}
			{list.error && !list.data ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
			{list.data && list.data.items.length === 0 ? (
				<EmptyState title={status === "submitted" ? "Nothing waiting for confirmation" : "No payments here"}>
					{status === "submitted"
						? "When a resident says they paid online, it shows up here so you can confirm it."
						: "Create a charge or generate this month’s rent to get started."}
				</EmptyState>
			) : null}

			{list.data && list.data.items.length > 0 ? (
				<>
					<ul className="space-y-3">
						{list.data.items.map((payment) => (
							<li className="rounded-2xl border border-line bg-card p-5" key={payment.id}>
								<div className="flex flex-wrap items-start justify-between gap-4">
									<div className="min-w-0">
										<div className="flex flex-wrap items-center gap-2">
											<p className="font-display text-xl font-semibold">
												{formatMoney(payment.amountMinor, payment.currency)}
											</p>
											<StatusBadge status={payment.status} />
											{payment.overdue ? <Badge tone="bad">Overdue</Badge> : null}
											<Badge tone="neutral">{humanize(payment.kind)}</Badge>
										</div>
										<p className="mt-1 text-sm font-semibold">{payment.residentName}</p>
										<p className="text-sm text-ink/65">
											{payment.description ?? humanize(payment.kind)}
											{payment.propertyName ? ` · ${payment.propertyName}` : ""}
											{payment.dueDate ? ` · Due ${formatDate(payment.dueDate)}` : ""}
										</p>
										{payment.status === "submitted" ? (
											<p className="mt-2 rounded-lg bg-sun/15 px-3 py-2 text-sm">
												Resident says they paid by <strong>{humanize(payment.method ?? "online")}</strong>, reference{" "}
												<strong className="font-mono">{payment.reference}</strong>
												{payment.submittedAt ? ` (${formatDateTime(payment.submittedAt)})` : ""}
											</p>
										) : null}
										{payment.status === "paid" ? (
											<p className="mt-1 text-xs text-ink/55">
												Paid {formatDateTime(payment.paidAt)} · {humanize(payment.method ?? "")}
												{payment.reference ? ` · ${payment.reference}` : ""}
												{payment.recordedByName ? ` · confirmed by ${payment.recordedByName}` : ""}
											</p>
										) : null}
										{payment.status === "pending" && payment.reviewNote ? (
											<p className="mt-1 text-xs text-clay">Sent back: {payment.reviewNote}</p>
										) : null}
										{payment.status === "void" ? (
											<p className="mt-1 text-xs text-ink/55">Voided: {payment.voidReason}</p>
										) : null}
									</div>
									<div className="flex flex-wrap gap-2">
										{payment.status === "submitted" ? (
											<>
												<Button onClick={() => openRecord(payment)} size="sm">
													Confirm received
												</Button>
												<Button
													onClick={() => {
														setDialogError(null);
														setRejectNote("");
														setRejecting(payment);
													}}
													size="sm"
													variant="secondary"
												>
													Not received
												</Button>
											</>
										) : null}
										{payment.status === "pending" ? (
											<Button onClick={() => openRecord(payment)} size="sm">
												Record payment
											</Button>
										) : null}
										{isManager && payment.status !== "void" ? (
											<Button
												onClick={() => {
													setDialogError(null);
													setVoidReason("");
													setVoiding(payment);
												}}
												size="sm"
												variant="ghost"
											>
												Void
											</Button>
										) : null}
									</div>
								</div>
							</li>
						))}
					</ul>

					<div className="mt-5 flex items-center justify-between text-sm">
						<Button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} size="sm" variant="secondary">
							Previous
						</Button>
						<span className="text-ink/55">
							Showing {offset + 1}–{offset + list.data.items.length}
						</span>
						<Button
							disabled={list.data.items.length < PAGE_SIZE}
							onClick={() => setOffset(offset + PAGE_SIZE)}
							size="sm"
							variant="secondary"
						>
							Next
						</Button>
					</div>
				</>
			) : null}

			<Modal
				footer={
					<>
						<Button disabled={busy} onClick={() => setRecording(null)} variant="secondary">
							Cancel
						</Button>
						<Button
							loading={busy}
							onClick={() =>
								recording &&
								run(
									() =>
										paymentApi.record(organizationId, recording.id, {
											method: recordMethod,
											reference: recordReference.trim() || null,
										}),
									`Payment of ${formatMoney(recording.amountMinor, recording.currency)} from ${recording.residentName} marked as paid.`,
									() => setRecording(null),
								)
							}
						>
							Mark as paid
						</Button>
					</>
				}
				onClose={busy ? () => undefined : () => setRecording(null)}
				open={recording !== null}
				title="Record payment"
			>
				<div className="space-y-4 text-sm">
					<p>
						{recording ? formatMoney(recording.amountMinor, recording.currency) : ""} from{" "}
						<strong>{recording?.residentName}</strong>. Only confirm after you have the money (cash in hand or
						a credit in your bank/UPI app).
					</p>
					<SelectField
						label="How was it paid?"
						onChange={(event) => setRecordMethod(event.target.value as PaymentMethod)}
						value={recordMethod}
					>
						{METHODS.map((method) => (
							<option key={method.value} value={method.value}>
								{method.label}
							</option>
						))}
					</SelectField>
					<TextField
						hint="Receipt number, UPI transaction id, or bank reference. Optional for cash."
						label="Reference"
						maxLength={120}
						onChange={(event) => setRecordReference(event.target.value)}
						value={recordReference}
					/>
					{dialogError ? <Alert tone="error">{dialogError}</Alert> : null}
				</div>
			</Modal>

			<Modal
				footer={
					<>
						<Button disabled={busy} onClick={() => setRejecting(null)} variant="secondary">
							Cancel
						</Button>
						<Button
							loading={busy}
							onClick={() =>
								rejecting &&
								run(
									() => paymentApi.reject(organizationId, rejecting.id, rejectNote.trim() || null),
									"Sent back to the resident as unpaid.",
									() => setRejecting(null),
								)
							}
							variant="danger"
						>
							Send back
						</Button>
					</>
				}
				onClose={busy ? () => undefined : () => setRejecting(null)}
				open={rejecting !== null}
				title="Payment not received?"
			>
				<div className="space-y-4 text-sm">
					<p>
						The charge goes back to <strong>pending</strong> and {rejecting?.residentName} is told right away.
					</p>
					<TextAreaField
						hint="Optional. Shown to the resident."
						label="Note"
						maxLength={300}
						onChange={(event) => setRejectNote(event.target.value)}
						value={rejectNote}
					/>
					{dialogError ? <Alert tone="error">{dialogError}</Alert> : null}
				</div>
			</Modal>

			<Modal
				footer={
					<>
						<Button disabled={busy} onClick={() => setVoiding(null)} variant="secondary">
							Cancel
						</Button>
						<Button
							disabled={voidReason.trim().length === 0}
							loading={busy}
							onClick={() =>
								voiding &&
								run(
									() => paymentApi.void(organizationId, voiding.id, voidReason.trim()),
									"Charge voided. It stays in the history for audit.",
									() => setVoiding(null),
								)
							}
							variant="danger"
						>
							Void charge
						</Button>
					</>
				}
				onClose={busy ? () => undefined : () => setVoiding(null)}
				open={voiding !== null}
				title="Void this charge?"
			>
				<div className="space-y-4 text-sm">
					<p>It will no longer count as owed or collected, but the record is kept.</p>
					<TextField
						label="Reason"
						maxLength={300}
						onChange={(event) => setVoidReason(event.target.value)}
						required
						value={voidReason}
					/>
					{dialogError ? <Alert tone="error">{dialogError}</Alert> : null}
				</div>
			</Modal>

			<NewChargeModal
				onClose={() => setCreating(false)}
				onCreated={(message) => {
					setNotice(message);
					setCreating(false);
					reloadAll();
				}}
				open={creating}
				organizationId={organizationId}
			/>
			<GenerateRentModal
				onClose={() => setGenerating(false)}
				onDone={(message) => {
					setNotice(message);
					setGenerating(false);
					reloadAll();
				}}
				open={generating}
				organizationId={organizationId}
			/>
		</>
	);
}

function NewChargeModal({
	open,
	organizationId,
	onClose,
	onCreated,
}: {
	open: boolean;
	organizationId: string;
	onClose: () => void;
	onCreated: (message: string) => void;
}) {
	const residents = useResource(
		() => (open ? residentApi.list(organizationId, { limit: 100 }) : Promise.resolve(null)),
		[organizationId, open],
	);
	const [residentId, setResidentId] = useState("");
	const [kind, setKind] = useState<PaymentKind>("rent");
	const [amount, setAmount] = useState("");
	const [description, setDescription] = useState("");
	const [dueDate, setDueDate] = useState(todayInputValue());
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit(event: FormEvent) {
		event.preventDefault();
		const amountMinor = rupeesToMinor(amount);
		if (!residentId) {
			setError("Choose a resident");
			return;
		}
		if (amountMinor === null || amountMinor <= 0) {
			setError("Enter the amount in rupees, for example 5000");
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const payment = await paymentApi.create(organizationId, {
				residentProfileId: residentId,
				kind,
				amountMinor,
				description: description.trim() || null,
				dueDate: dueDate || null,
			});
			setAmount("");
			setDescription("");
			onCreated(`Charge of ${formatMoney(payment.amountMinor, payment.currency)} created for ${payment.residentName}.`);
		} catch (caught) {
			setError(errorMessage(caught, "Unable to create the charge"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Modal
			footer={
				<>
					<Button disabled={busy} onClick={onClose} variant="secondary">
						Cancel
					</Button>
					<Button form="new-charge-form" loading={busy} type="submit">
						Create charge
					</Button>
				</>
			}
			onClose={busy ? () => undefined : onClose}
			open={open}
			title="New charge"
		>
			<form className="space-y-4" id="new-charge-form" noValidate onSubmit={submit}>
				{residents.loading && !residents.data ? <LoadingBlock label="Loading residents" /> : null}
				<SelectField
					label="Resident"
					onChange={(event) => setResidentId(event.target.value)}
					required
					value={residentId}
				>
					<option value="">Choose a resident…</option>
					{(residents.data?.items ?? []).map((resident) => (
						<option key={resident.id} value={resident.id}>
							{resident.fullName}
							{resident.activeStay ? ` · ${resident.activeStay.propertyName}` : ""}
						</option>
					))}
				</SelectField>
				<SelectField label="Type" onChange={(event) => setKind(event.target.value as PaymentKind)} value={kind}>
					{KINDS.map((item) => (
						<option key={item.value} value={item.value}>
							{item.label}
						</option>
					))}
				</SelectField>
				<TextField
					hint="In rupees"
					inputMode="decimal"
					label="Amount (₹)"
					onChange={(event) => setAmount(event.target.value)}
					required
					value={amount}
				/>
				<TextField
					label="Due date"
					onChange={(event) => setDueDate(event.target.value)}
					type="date"
					value={dueDate}
				/>
				<TextField
					label="Description"
					maxLength={200}
					onChange={(event) => setDescription(event.target.value)}
					value={description}
				/>
				{error ? <Alert tone="error">{error}</Alert> : null}
			</form>
		</Modal>
	);
}

function GenerateRentModal({
	open,
	organizationId,
	onClose,
	onDone,
}: {
	open: boolean;
	organizationId: string;
	onClose: () => void;
	onDone: (message: string) => void;
}) {
	const [period, setPeriod] = useState(currentPeriod());
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit() {
		if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
			setError("Choose a month");
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const result = await paymentApi.generateRent(organizationId, { period });
			onDone(
				`Rent for ${period}: ${result.created} charge${result.created === 1 ? "" : "s"} created, ${result.skipped} skipped (already billed or no room price).`,
			);
		} catch (caught) {
			setError(errorMessage(caught, "Unable to generate rent"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Modal
			footer={
				<>
					<Button disabled={busy} onClick={onClose} variant="secondary">
						Cancel
					</Button>
					<Button loading={busy} onClick={submit}>
						Generate
					</Button>
				</>
			}
			onClose={busy ? () => undefined : onClose}
			open={open}
			title="Generate monthly rent"
		>
			<div className="space-y-4 text-sm">
				<p>
					Creates one rent charge for every resident with an active stay in a room that has a monthly rent set.
					Running it twice for the same month never double-bills anyone.
				</p>
				<TextField label="Month" onChange={(event) => setPeriod(event.target.value)} type="month" value={period} />
				{error ? <Alert tone="error">{error}</Alert> : null}
			</div>
		</Modal>
	);
}
