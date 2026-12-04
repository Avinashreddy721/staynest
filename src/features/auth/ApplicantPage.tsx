import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import type { MyApplicationResponse } from "../../../shared/types/residents.ts";
import { homePathFor } from "../../auth/roles.ts";
import { useAuth } from "../../auth/useAuth.ts";
import { ApplicationList } from "../../components/ApplicationList.tsx";
import { Brand } from "../../components/Brand.tsx";
import { VerifyBanner } from "../../components/VerifyBanner.tsx";
import { Button, EmptyState, ErrorState, LoadingBlock } from "../../components/ui/index.tsx";
import { publicApi, residentApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";

type ApplicationWithOrg = MyApplicationResponse & { organizationName: string };

/**
 * Signed-in users with no active membership yet (pending or rejected applicants).
 * Applicants have no organization membership, so we check each public organization
 * for the caller's own applications.
 */
export function ApplicantPage() {
	const { user, memberships, activeMembership, refresh, logout } = useAuth();
	const navigate = useNavigate();
	const [checking, setChecking] = useState(false);

	const applications = useResource(async () => {
		const organizations = await publicApi.organizations(50);
		const results = await Promise.allSettled(
			organizations.items.map(async (organization) => {
				const result = await residentApi.myApplications(organization.id);
				return result.items.map<ApplicationWithOrg>((item) => ({
					...item,
					organizationName: organization.name,
				}));
			}),
		);
		return results
			.flatMap((result) => (result.status === "fulfilled" ? result.value : []))
			.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
	}, []);

	if (activeMembership) {
		return <Navigate replace to={homePathFor(memberships)} />;
	}

	async function checkAgain() {
		setChecking(true);
		try {
			await refresh();
		} finally {
			applications.reload();
			setChecking(false);
		}
	}

	async function signOut() {
		await logout();
		navigate("/login", { replace: true });
	}

	return (
		<div className="min-h-svh bg-paper">
			<header className="border-b border-line bg-card">
				<div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-4">
					<Brand />
					<Button onClick={signOut} size="sm" variant="secondary">
						Sign out
					</Button>
				</div>
			</header>
			<main className="mx-auto max-w-3xl px-5 py-10">
				<p className="text-xs font-bold tracking-[0.2em] text-sage uppercase">Your application</p>
				<h1 className="mt-2 font-display text-4xl font-semibold">Hello, {user?.fullName}</h1>
				<p className="mt-2 text-sm text-ink/65">
					Here is where your application stands. Once a property owner or admin approves it, your
					resident workspace opens automatically.
				</p>

				<div className="mt-8">
					<VerifyBanner />
					{applications.loading && !applications.data ? <LoadingBlock label="Checking your applications" /> : null}
					{applications.error && !applications.data ? (
						<ErrorState error={applications.error} onRetry={applications.reload} />
					) : null}
					{applications.data && applications.data.length === 0 ? (
						<EmptyState title="No applications found">
							We couldn’t find an application for this account. If you just registered, try again in a
							moment.
						</EmptyState>
					) : null}
					{applications.data && applications.data.length > 0 ? (
						<ApplicationList items={applications.data} />
					) : null}
				</div>

				<div className="mt-8">
					<Button loading={checking} onClick={checkAgain} variant="secondary">
						Check for updates
					</Button>
				</div>
			</main>
		</div>
	);
}
