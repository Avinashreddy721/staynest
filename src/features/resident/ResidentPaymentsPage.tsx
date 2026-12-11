import { useState } from "react";
import type { PaymentMethod, PaymentResponse } from "../../../shared/types/payments.ts";
import { useOrganizationId } from "../../auth/useAuth.ts";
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
	SectionTitle,
	SelectField,
	StatusBadge,
	TextField,
} from "../../components/ui/index.tsx";
import { errorMessage } from "../../lib/api.ts";
import { formatDate, formatDateTime, humanize } from "../../lib/format.ts";
import { formatMoney } from "../../lib/money.ts";
import { paymentApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { useRealtimeRefresh } from "../../realtime/useRealtime.ts";

const ONLINE_METHODS: Array<{ value: PaymentMethod; label: string }> = [
	{ value: "upi", label: "UPI" },
	{ value: "bank_transfer", label: "Bank transfer" },
	{ value: "card", label: "Card" },
	{ value: "online", label: "Other online" },
];

function PaymentRow({
	payment,
	onPay,
}: {
	payment: PaymentResponse;
	onPay?: (payment: PaymentResponse) => void;
}) {
	return (
		<li className="rounded-2xl border border-line bg-card p-5">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<p className="font-display text-xl font-semibold">{formatMoney(payment.amountMinor, payment.currency)}</p>
						<StatusBadge status={payment.status} />
						{payment.overdue ? <Badge tone="bad">Overdue</Badge> : null}
					</div>
					<p className="mt-1 text-sm text-ink/70">
						{payment.description ?? humanize(payment.kind)}
						{payment.dueDate ? ` · Due ${formatDate(payment.dueDate)}` : ""}
					</p>
					{payment.status === "submitted" ? (
						<p className="mt-1 text-xs text-ink/55">
							You reported {humanize(payment.method ?? "")} payment ({payment.reference}). Waiting for the hostel to
							confirm.
						</p>
					) : null}
					{payment.status === "paid" ? (
						<p className="mt-1 text-xs text-ink/55">
							Paid {formatDateTime(payment.paidAt)} · {humanize(payment.method ?? "")}
						</p>
					) : null}
					{payment.status === "pending" && payment.reviewNote ? (
						<p className="mt-1 text-sm text-clay">The hostel couldn’t confirm your last payment: {payment.reviewNote}</p>
					) : null}
				</div>
				{payment.status === "pending" && onPay ? (
					<Button onClick={() => onPay(payment)} size="sm">
						I’ve paid
					</Button>
				) : null}
			</div>
		</li>
	);
}

export function ResidentPaymentsPage() {
	const organizationId = useOrganizationId();
	const { data, error, loading, reload } = useResource(() => paymentApi.mine(organizationId), [organizationId]);
	useRealtimeRefresh(reload, ["payment."]);

	const [paying, setPaying] = useState<PaymentResponse | null>(null);
	const [method, setMethod] = useState<PaymentMethod>("upi");
	const [reference, setReference] = useState("");
	const [busy, setBusy] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const items = data?.items ?? [];
	const open = items.filter((payment) => payment.status === "pending" || payment.status === "submitted");
	const history = items.filter((payment) => payment.status === "paid" || payment.status === "void");

	async function submit() {
		if (!paying) {
			return;
		}
		if (reference.trim().length === 0) {
			setDialogError("Enter the transaction reference so the hostel can match your payment");
			return;
		}
		setBusy(true);
		setDialogError(null);
		try {
			await paymentApi.submit(organizationId, paying.id, { method, reference: reference.trim() });
			setNotice("Thanks. The hostel has been told and will confirm your payment shortly.");
			setPaying(null);
			setReference("");
			reload();
		} catch (caught) {
			setDialogError(errorMessage(caught, "Unable to send your payment details"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<>
			<PageHeader
				subtitle="Pay the hostel by UPI, bank transfer or cash, then tell us here. Cash is recorded by the hostel when they receive it."
				title="Payments"
			/>
			{notice ? (
				<Alert className="mb-5" tone="success">
					{notice}
				</Alert>
			) : null}

			{loading && !data ? <LoadingBlock label="Loading payments" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}

			{data ? (
				<div className="space-y-8">
					<section>
						<SectionTitle>To pay</SectionTitle>
						{open.length === 0 ? (
							<EmptyState title="You’re all paid up">New charges from the hostel will appear here instantly.</EmptyState>
						) : (
							<ul className="space-y-3">
								{open.map((payment) => (
									<PaymentRow
										key={payment.id}
										onPay={(item) => {
											setDialogError(null);
											setMethod("upi");
											setReference("");
											setPaying(item);
										}}
										payment={payment}
									/>
								))}
							</ul>
						)}
					</section>

					{history.length > 0 ? (
						<section>
							<SectionTitle>History</SectionTitle>
							<ul className="space-y-3">
								{history.map((payment) => (
									<PaymentRow key={payment.id} payment={payment} />
								))}
							</ul>
						</section>
					) : null}

					<Card>
						<p className="text-sm text-ink/70">
							Paid in cash? Hand it to the hostel team. They record it and it shows up here as paid automatically.
						</p>
					</Card>
				</div>
			) : null}

			<Modal
				footer={
					<>
						<Button disabled={busy} onClick={() => setPaying(null)} variant="secondary">
							Cancel
						</Button>
						<Button loading={busy} onClick={submit}>
							Send to hostel
						</Button>
					</>
				}
				onClose={busy ? () => undefined : () => setPaying(null)}
				open={paying !== null}
				title="Tell the hostel you paid"
			>
				<div className="space-y-4 text-sm">
					<p>
						Pay <strong>{paying ? formatMoney(paying.amountMinor, paying.currency) : ""}</strong> using the
						hostel’s UPI or bank details first, then enter the transaction reference below. The hostel confirms
						it once the money arrives.
					</p>
					<SelectField label="How did you pay?" onChange={(event) => setMethod(event.target.value as PaymentMethod)} value={method}>
						{ONLINE_METHODS.map((item) => (
							<option key={item.value} value={item.value}>
								{item.label}
							</option>
						))}
					</SelectField>
					<TextField
						hint="UPI transaction id, bank reference or UTR number."
						label="Transaction reference"
						maxLength={120}
						onChange={(event) => setReference(event.target.value)}
						required
						value={reference}
					/>
					{dialogError ? <Alert tone="error">{dialogError}</Alert> : null}
				</div>
			</Modal>
		</>
	);
}
