import { useAuth } from "../../auth/useAuth.ts";
import { ChangePasswordCard } from "../../components/ChangePasswordCard.tsx";
import { Card, DefinitionList, PageHeader } from "../../components/ui/index.tsx";
import { humanize } from "../../lib/format.ts";

export function AdminAccountPage() {
	const { user, activeMembership } = useAuth();
	return (
		<>
			<PageHeader subtitle="Your sign-in details and password." title="Account" />
			<div className="space-y-6">
				<Card>
					<DefinitionList
						items={[
							["Name", user?.fullName],
							["Email", user?.email],
							["Email verified", user?.emailVerified ? "Yes" : "Not yet"],
							["Role", activeMembership ? humanize(activeMembership.role) : "—"],
						]}
					/>
				</Card>
				<ChangePasswordCard />
			</div>
		</>
	);
}
