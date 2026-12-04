import type { MyApplicationResponse } from "../../shared/types/residents.ts";
import { formatDateTime } from "../lib/format.ts";
import { Alert, Card, StatusBadge } from "./ui/index.tsx";

export function ApplicationList({
	items,
	organizationName,
}: {
	items: Array<MyApplicationResponse & { organizationName?: string }>;
	organizationName?: string;
}) {
	return (
		<ul className="space-y-4">
			{items.map((application) => (
				<li key={application.id}>
					<Card as="article">
						<div className="flex flex-wrap items-start justify-between gap-3">
							<div>
								<p className="font-display text-xl font-semibold">
									{application.organizationName ?? organizationName ?? "Application"}
								</p>
								<p className="text-sm text-ink/60">
									{application.requestedPropertyName
										? `Preferred property: ${application.requestedPropertyName}`
										: "No property preference"}
								</p>
							</div>
							<StatusBadge status={application.status} />
						</div>
						<p className="mt-4 text-sm text-ink/70">
							Submitted {formatDateTime(application.submittedAt)}
							{application.reviewedAt ? ` · Reviewed ${formatDateTime(application.reviewedAt)}` : ""}
						</p>
						{application.status === "pending" ? (
							<Alert className="mt-4" tone="info">
								The property team is reviewing your application. You’ll get access to your resident
								workspace once it’s approved.
							</Alert>
						) : null}
						{application.status === "rejected" ? (
							<Alert className="mt-4" tone="error" title="Application not approved">
								{application.rejectionReason ?? "No reason was given. Contact the property team for details."}
							</Alert>
						) : null}
						{application.status === "approved" ? (
							<Alert className="mt-4" tone="success">
								Approved. Your room and bed will appear under “My stay” once assigned.
							</Alert>
						) : null}
					</Card>
				</li>
			))}
		</ul>
	);
}
