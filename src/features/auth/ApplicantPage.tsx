import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { homePathFor } from "../../auth/roles.ts";
import { useAuth } from "../../auth/useAuth.ts";
import {
	ApplicationDetailsFields,
	detailsToInput,
	emptyApplicationDetails,
	HostelPicker,
	validateApplicationDetails,
	type ApplicationDetailsForm,
} from "../../components/ApplicationFields.tsx";
import { ApplicationList } from "../../components/ApplicationList.tsx";
import { Brand } from "../../components/Brand.tsx";
import { VerifyBanner } from "../../components/VerifyBanner.tsx";
import {
	Alert,
	Button,
	Card,
	EmptyState,
	ErrorState,
	LoadingBlock,
	SectionTitle,
} from "../../components/ui/index.tsx";
import { errorMessage } from "../../lib/api.ts";
import { publicApi, residentApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { hasErrors, type Errors } from "../../lib/validation.ts";
import { useRealtimeRefresh } from "../../realtime/useRealtime.ts";

/**
 * Signed-in users with no active membership yet (pending or rejected applicants).
 * Applications can be made to several hostel businesses; the list comes from one
 * endpoint and updates live. An approval arrives over the user's realtime channel,
 * which reloads the session and opens the resident workspace without a manual refresh.
 */
export function ApplicantPage() {
	const { user, memberships, activeMembership, refresh, logout } = useAuth();
	const navigate = useNavigate();
	const [checking, setChecking] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	const applications = useResource(() => residentApi.myApplicationsAll(), []);
	const organizations = useResource(() => publicApi.organizations(50), []);

	useRealtimeRefresh(() => {
		applications.reload();
		void refresh();
	}, ["application."]);

	const [applying, setApplying] = useState(false);
	const [organizationId, setOrganizationId] = useState("");
	const [propertyId, setPropertyId] = useState("");
	const [details, setDetails] = useState<ApplicationDetailsForm>(emptyApplicationDetails);
	const [detailErrors, setDetailErrors] = useState<Errors<keyof ApplicationDetailsForm>>({});
	const [submitting, setSubmitting] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [withdrawing, setWithdrawing] = useState<string | null>(null);

	if (activeMembership) {
		return <Navigate replace to={homePathFor(memberships)} />;
	}

	const orgItems = organizations.data?.items ?? [];
	const chosenOrganizationId = organizationId || orgItems[0]?.id || "";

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

	async function apply(event: FormEvent) {
		event.preventDefault();
		const errors = validateApplicationDetails(details);
		setDetailErrors(errors);
		setFormError(null);
		if (hasErrors(errors)) {
			return;
		}
		if (!chosenOrganizationId) {
			setFormError("Choose a hostel business");
			return;
		}
		setSubmitting(true);
		try {
			await residentApi.submitApplication(chosenOrganizationId, {
				requestedPropertyId: propertyId || null,
				...detailsToInput(details),
			});
			setNotice("Application sent. The hostel team has been notified.");
			setApplying(false);
			setDetails(emptyApplicationDetails);
			setPropertyId("");
			applications.reload();
		} catch (caught) {
			setFormError(errorMessage(caught, "Unable to send your application"));
		} finally {
			setSubmitting(false);
		}
	}

	async function withdraw(applicationOrganizationId: string, applicationId: string) {
		setWithdrawing(applicationId);
		try {
			await residentApi.withdrawApplication(applicationOrganizationId, applicationId);
			setNotice("Application withdrawn.");
			applications.reload();
		} catch (caught) {
			setNotice(errorMessage(caught, "Unable to withdraw the application"));
		} finally {
			setWithdrawing(null);
		}
	}

	const items = applications.data?.items ?? [];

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
				<p className="text-xs font-bold tracking-[0.2em] text-sage uppercase">Your applications</p>
				<h1 className="mt-2 font-display text-4xl font-semibold">Hello, {user?.fullName}</h1>
				<p className="mt-2 text-sm text-ink/65">
					Here is where your applications stand. This page updates by itself: the moment a hostel approves you,
					your resident workspace opens.
				</p>

				<div className="mt-8 space-y-4">
					<VerifyBanner />
					{notice ? <Alert tone="info">{notice}</Alert> : null}
					{applications.loading && !applications.data ? <LoadingBlock label="Checking your applications" /> : null}
					{applications.error && !applications.data ? (
						<ErrorState error={applications.error} onRetry={applications.reload} />
					) : null}
					{applications.data && items.length === 0 ? (
						<EmptyState title="No applications found">
							We couldn’t find an application for this account. You can apply to a hostel below.
						</EmptyState>
					) : null}
					{items.length > 0 ? (
						<>
							<ApplicationList items={items} />
							{items.some((item) => item.status === "pending") ? (
								<div className="flex flex-wrap gap-2">
									{items
										.filter((item) => item.status === "pending")
										.map((item) => (
											<Button
												key={item.id}
												loading={withdrawing === item.id}
												onClick={() => withdraw(item.organizationId, item.id)}
												size="sm"
												variant="ghost"
											>
												Withdraw application to {item.organizationName}
											</Button>
										))}
								</div>
							) : null}
						</>
					) : null}
				</div>

				<div className="mt-8 flex flex-wrap gap-3">
					<Button loading={checking} onClick={checkAgain} variant="secondary">
						Check for updates
					</Button>
					{!applying ? (
						<Button onClick={() => setApplying(true)} variant="secondary">
							Apply to another hostel
						</Button>
					) : null}
				</div>

				{applying ? (
					<Card className="mt-8">
						<SectionTitle>Apply to a hostel</SectionTitle>
						<form className="space-y-5" noValidate onSubmit={apply}>
							{formError ? <Alert tone="error">{formError}</Alert> : null}
							{organizations.loading && !organizations.data ? <LoadingBlock label="Loading hostels" /> : null}
							<HostelPicker
								onOrganizationChange={setOrganizationId}
								onPropertyChange={setPropertyId}
								organizationId={chosenOrganizationId}
								organizations={orgItems}
								propertyId={propertyId}
							/>
							<ApplicationDetailsFields errors={detailErrors} onChange={setDetails} value={details} />
							<div className="flex gap-2">
								<Button loading={submitting} type="submit">
									Send application
								</Button>
								<Button onClick={() => setApplying(false)} variant="ghost">
									Cancel
								</Button>
							</div>
						</form>
					</Card>
				) : null}
			</main>
		</div>
	);
}
