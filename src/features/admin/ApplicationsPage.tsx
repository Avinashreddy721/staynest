import { useState } from "react";
import type { ApplicationStatus, ResidentApplicationResponse } from "../../../shared/types/residents.ts";
import { useAuth, useOrganizationId } from "../../auth/useAuth.ts";
import {
	Alert,
	Badge,
	Button,
	ConfirmDialog,
	EmptyState,
	ErrorState,
	LoadingBlock,
	Modal,
	PageHeader,
	SelectField,
	StatusBadge,
	TextAreaField,
} from "../../components/ui/index.tsx";
import { errorMessage } from "../../lib/api.ts";
import { formatDateTime } from "../../lib/format.ts";
import { residentApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";

const PAGE_SIZE = 25;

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

	const [approving, setApproving] = useState<ResidentApplicationResponse | null>(null);
	const [rejecting, setRejecting] = useState<ResidentApplicationResponse | null>(null);
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	async function approve() {
		if (!approving) {
			return;
		}
		setBusy(true);
		setDialogError(null);
		try {
			await residentApi.approveApplication(organizationId, approving.id);
			setNotice(`${approving.applicantName} was approved and now has a resident profile.`);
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
											<Button
												onClick={() => {
													setDialogError(null);
													setApproving(application);
												}}
												size="sm"
											>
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

			<ConfirmDialog
				busy={busy}
				confirmLabel="Approve application"
				error={dialogError}
				onCancel={() => setApproving(null)}
				onConfirm={approve}
				open={approving !== null}
				title="Approve this application?"
				tone="primary"
			>
				<p>
					<strong>{approving?.applicantName}</strong> ({approving?.applicantEmail}) will become a resident
					of this organization and get access to the resident workspace.
				</p>
			</ConfirmDialog>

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
