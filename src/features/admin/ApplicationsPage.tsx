import { useState } from "react";
import type { ApplicationStatus, ResidentApplicationResponse } from "../../../shared/types/residents.ts";
import { useAuth, useOrganizationId } from "../../auth/useAuth.ts";
import {
	Alert,
	Badge,
	Button,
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
import { formatDate, formatDateTime, todayInputValue } from "../../lib/format.ts";
import { inventoryApi, residentApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { useRealtimeRefresh } from "../../realtime/useRealtime.ts";

const PAGE_SIZE = 25;

function ApplicantDetails({ application }: { application: ResidentApplicationResponse }) {
	const rows: Array<[string, string | null]> = [
		["Phone", application.phone ?? application.applicantPhone],
		["Wants to move in", application.desiredMoveInDate ? formatDate(application.desiredMoveInDate) : null],
		[
			"Sharing",
			application.preferredSharing === null
				? null
				: application.preferredSharing === 1
					? "Single room"
					: `${application.preferredSharing} per room`,
		],
		["Student / working at", application.occupation],
		[
			"Emergency contact",
			application.emergencyContactName
				? `${application.emergencyContactName}${application.emergencyContactPhone ? ` · ${application.emergencyContactPhone}` : ""}`
				: null,
		],
		["Notes", application.notes],
	];
	const filled = rows.filter(([, value]) => value);
	if (filled.length === 0) {
		return null;
	}
	return (
		<dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
			{filled.map(([label, value]) => (
				<div key={label}>
					<dt className="text-xs font-semibold tracking-wide text-ink/45 uppercase">{label}</dt>
					<dd className="font-medium break-words">{value}</dd>
				</div>
			))}
		</dl>
	);
}

export function ApplicationsPage() {
	const organizationId = useOrganizationId();
	const { isManager } = useAuth();
	const [status, setStatus] = useState<"" | ApplicationStatus>("pending");
	const [offset, setOffset] = useState(0);

	const { data, error, loading, reload } = useResource(
		() =>
			residentApi.listApplications(organizationId, {
				status: status || undefined,
				limit: PAGE_SIZE,
				offset,
			}),
		[organizationId, status, offset],
	);

	useRealtimeRefresh(reload, ["application."]);

	const [approving, setApproving] = useState<ResidentApplicationResponse | null>(null);
	const [rejecting, setRejecting] = useState<ResidentApplicationResponse | null>(null);
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [bedId, setBedId] = useState("");
	const [startDate, setStartDate] = useState(todayInputValue());

	const beds = useResource(
		() =>
			approving
				? inventoryApi.searchBeds(organizationId, {
						propertyId: approving.requestedPropertyId ?? undefined,
						status: "available",
						limit: 100,
					})
				: Promise.resolve(null),
		[organizationId, approving?.id],
	);

	function startApproving(application: ResidentApplicationResponse) {
		setDialogError(null);
		setBedId("");
		setStartDate(application.desiredMoveInDate ?? todayInputValue());
		setApproving(application);
	}

	async function approve() {
		if (!approving) {
			return;
		}
		setBusy(true);
		setDialogError(null);
		try {
			const result = await residentApi.approveApplication(
				organizationId,
				approving.id,
				bedId ? { bedId, startDate } : undefined,
			);
			setNotice(
				result.reservationWarning
					? `${approving.applicantName} was approved. ${result.reservationWarning}`
					: result.stay
						? `${approving.applicantName} was approved. Bed ${result.stay.bedLabel.toUpperCase()} in ${result.stay.roomName} is reserved${
								result.charges.length > 0
									? ` and ${result.charges.length} charge${result.charges.length === 1 ? "" : "s"} were created`
									: ""
							}.`
						: `${approving.applicantName} was approved and now has a resident profile. Assign a bed from Stays when ready.`,
			);
			setApproving(null);
			reload();
		} catch (caught) {
			setDialogError(errorMessage(caught, "Unable to approve application"));
		} finally {
			setBusy(false);
		}
	}

	async function reject() {
		if (!rejecting) {
			return;
		}
		if (reason.trim().length > 500) {
			setDialogError("Reason must be 500 characters or fewer");
			return;
		}
		setBusy(true);
		setDialogError(null);
		try {
			await residentApi.rejectApplication(organizationId, rejecting.id, reason.trim() || null);
			setNotice(`${rejecting.applicantName}’s application was rejected.`);
			setRejecting(null);
			setReason("");
			reload();
		} catch (caught) {
			setDialogError(errorMessage(caught, "Unable to reject application"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<>
			<PageHeader
				subtitle={
					isManager
						? "Review resident applications. Approving creates a resident profile."
						: "Resident applications. Only owners and admins can approve or reject."
				}
				title="Applications"
			/>

			{!isManager ? (
				<Alert className="mb-5" tone="info">
					You have view-only access to applications.
				</Alert>
			) : null}
			{notice ? <Alert className="mb-5" tone="success">{notice}</Alert> : null}

			<div className="mb-5 w-48">
				<SelectField
					label="Status"
					onChange={(event) => {
						setStatus(event.target.value as "" | ApplicationStatus);
						setOffset(0);
					}}
					value={status}
				>
					<option value="pending">Pending</option>
					<option value="approved">Approved</option>
					<option value="rejected">Rejected</option>
					<option value="withdrawn">Withdrawn</option>
					<option value="">All</option>
				</SelectField>
			</div>

			{loading && !data ? <LoadingBlock label="Loading applications" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
			{data && data.items.length === 0 ? (
				<EmptyState title={status === "pending" ? "No applications waiting" : "Nothing here"}>
					{status === "pending"
						? "New resident applications will appear here for review."
						: "No applications match this filter."}
				</EmptyState>
			) : null}

			{data && data.items.length > 0 ? (
				<>
					<ul className="space-y-3">
						{data.items.map((application) => (
							<li className="rounded-2xl border border-line bg-card p-5" key={application.id}>
								<div className="flex flex-wrap items-start justify-between gap-4">
									<div className="min-w-0">
										<div className="flex flex-wrap items-center gap-2">
											<p className="font-display text-xl font-semibold">{application.applicantName}</p>
											<StatusBadge status={application.status} />
											{application.applicantEmailVerified ? (
												<Badge tone="good">Email verified</Badge>
											) : (
												<Badge tone="warn">Email unverified</Badge>
											)}
										</div>
										<p className="mt-1 text-sm text-ink/65">
											{application.applicantEmail}
											{application.applicantPhone ? ` · ${application.applicantPhone}` : ""}
										</p>
										<p className="mt-2 text-sm text-ink/65">
											{application.requestedPropertyName
												? `Wants: ${application.requestedPropertyName}`
												: "No property preference"}{" "}
											· Submitted {formatDateTime(application.submittedAt)}
										</p>
										<ApplicantDetails application={application} />
										{application.reviewedAt ? (
											<p className="mt-1 text-xs text-ink/55">
												Reviewed {formatDateTime(application.reviewedAt)}
												{application.reviewedByName ? ` by ${application.reviewedByName}` : ""}
												{application.rejectionReason ? ` · Reason: ${application.rejectionReason}` : ""}
											</p>
										) : null}
									</div>
									{isManager && application.status === "pending" ? (
										<div className="flex gap-2">
											<Button onClick={() => startApproving(application)} size="sm">
												Approve
											</Button>
											<Button
												onClick={() => {
													setDialogError(null);
													setReason("");
													setRejecting(application);
												}}
												size="sm"
												variant="secondary"
											>
												Reject
											</Button>
										</div>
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
						<Button
							disabled={data.items.length < PAGE_SIZE}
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
						<Button disabled={busy} onClick={() => setApproving(null)} variant="secondary">
							Cancel
						</Button>
						<Button loading={busy} onClick={approve}>
							{bedId ? "Approve and reserve bed" : "Approve"}
						</Button>
					</>
				}
				onClose={busy ? () => undefined : () => setApproving(null)}
				open={approving !== null}
				title="Approve this application?"
				wide
			>
				<div className="space-y-4 text-sm">
					<p>
						<strong>{approving?.applicantName}</strong> ({approving?.applicantEmail}) will become a resident
						and get access to the resident workspace.
					</p>
					<div className="rounded-xl border border-line bg-mist/50 p-4">
						<p className="font-semibold">Reserve a bed now (recommended)</p>
						<p className="mt-0.5 text-xs text-ink/60">
							The bed is held for them, and their security deposit and first month’s rent are created from the
							room’s prices. You can also leave this empty and assign a bed later from Stays.
						</p>
						<div className="mt-3 grid gap-3 sm:grid-cols-2">
							<SelectField
								label={approving?.requestedPropertyName ? `Available beds · ${approving.requestedPropertyName}` : "Available beds"}
								onChange={(event) => setBedId(event.target.value)}
								value={bedId}
							>
								<option value="">Decide later</option>
								{(beds.data?.items ?? []).map((bed) => (
									<option key={bed.id} value={bed.id}>
										{bed.propertyName} · {bed.roomName} · Bed {bed.label.toUpperCase()}
									</option>
								))}
							</SelectField>
							<TextField
								disabled={!bedId}
								label="Move-in date"
								onChange={(event) => setStartDate(event.target.value)}
								type="date"
								value={startDate}
							/>
						</div>
						{beds.data && beds.data.items.length === 0 ? (
							<p className="mt-2 text-xs text-clay">No available beds{approving?.requestedPropertyName ? " in the requested hostel" : ""}.</p>
						) : null}
					</div>
					{dialogError ? <Alert tone="error">{dialogError}</Alert> : null}
				</div>
			</Modal>

			<Modal
				footer={
					<>
						<Button disabled={busy} onClick={() => setRejecting(null)} variant="secondary">
							Cancel
						</Button>
						<Button loading={busy} onClick={reject} variant="danger">
							Reject application
						</Button>
					</>
				}
				onClose={busy ? () => undefined : () => setRejecting(null)}
				open={rejecting !== null}
				title="Reject this application?"
			>
				<div className="space-y-4 text-sm">
					<p>
						<strong>{rejecting?.applicantName}</strong> will see the application as rejected. This can’t be
						undone from here.
					</p>
					<TextAreaField
						hint={`Optional. Shown to the applicant. ${reason.length}/500`}
						label="Reason"
						maxLength={500}
						onChange={(event) => setReason(event.target.value)}
						value={reason}
					/>
					{dialogError ? <Alert tone="error">{dialogError}</Alert> : null}
				</div>
			</Modal>
		</>
	);
}
