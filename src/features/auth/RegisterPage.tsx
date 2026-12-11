import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../../auth/useAuth.ts";
import {
	ApplicationDetailsFields,
	detailsToInput,
	emptyApplicationDetails,
	HostelPicker,
	validateApplicationDetails,
	type ApplicationDetailsForm,
} from "../../components/ApplicationFields.tsx";
import { Alert, Button, LoadingBlock, TextField } from "../../components/ui/index.tsx";
import { errorMessage, fieldErrorsOf } from "../../lib/api.ts";
import { publicApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import {
	hasErrors,
	validateEmail,
	validateNewPassword,
	validateRequired,
	type Errors,
} from "../../lib/validation.ts";

type FieldName = "fullName" | "email" | "password" | "confirmPassword";

export function RegisterPage() {
	const { register } = useAuth();
	const navigate = useNavigate();
	const organizations = useResource(() => publicApi.organizations(50), []);
	const [searchParams] = useSearchParams();
	const wantedSlug = searchParams.get("org");
	const [pickedOrganizationId, setPickedOrganizationId] = useState("");
	const [propertyId, setPropertyId] = useState(searchParams.get("property") ?? "");
	const [details, setDetails] = useState<ApplicationDetailsForm>(emptyApplicationDetails);
	const [detailErrors, setDetailErrors] = useState<Errors<keyof ApplicationDetailsForm>>({});

	const [fullName, setFullName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [errors, setErrors] = useState<Errors<FieldName>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	const items = organizations.data?.items ?? [];
	// ?org=<slug> (from a hostel's own page or listing) preselects the business.
	const preselected = items.find((item) => item.slug === wantedSlug)?.id;
	const organizationId = pickedOrganizationId || preselected || items[0]?.id || "";

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<FieldName> = {};
		const checks: Array<[FieldName, string | undefined]> = [
			["fullName", validateRequired(fullName, "Full name")],
			["email", validateEmail(email)],
			["password", validateNewPassword(password)],
			["confirmPassword", confirmPassword === password ? undefined : "Passwords do not match"],
		];
		for (const [key, message] of checks) {
			if (message) {
				next[key] = message;
			}
		}
		setErrors(next);
		const nextDetailErrors = validateApplicationDetails(details);
		setDetailErrors(nextDetailErrors);
		setFormError(null);
		if (hasErrors(next) || hasErrors(nextDetailErrors)) {
			return;
		}
		if (!organizationId) {
			setFormError("Registration is not open yet. Ask the hostel admin to finish setup.");
			return;
		}

		setSubmitting(true);
		try {
			await register({
				fullName: fullName.trim(),
				email: email.trim(),
				password,
				confirmPassword,
				organizationId,
				requestedPropertyId: propertyId || null,
				...detailsToInput(details),
			});
			navigate(`/verify-email?email=${encodeURIComponent(email.trim())}`, {
				replace: true,
				state: { registered: true },
			});
		} catch (error) {
			const serverFields = fieldErrorsOf(error);
			setErrors({
				fullName: serverFields.fullName,
				email: serverFields.email,
				password: serverFields.password,
				confirmPassword: serverFields.confirmPassword,
			});
			setFormError(errorMessage(error, "Unable to register"));
			setSubmitting(false);
		}
	}

	return (
		<div>
			<h1 className="font-display text-4xl font-semibold">Apply for a bed</h1>
			<p className="mt-2 text-sm text-ink/65">
				Create your account and send an application. The hostel team reviews it and assigns your room.
			</p>

			{organizations.loading && !organizations.data ? (
				<div className="mt-8">
					<LoadingBlock label="Loading registration" />
				</div>
			) : null}

			{organizations.error && !organizations.data ? (
				<Alert className="mt-8" tone="error">
					We couldn’t prepare registration. {errorMessage(organizations.error)}{" "}
					<button className="font-semibold underline" onClick={organizations.reload} type="button">
						Retry
					</button>
				</Alert>
			) : null}

			{organizations.data && items.length === 0 ? (
				<Alert className="mt-8" tone="info" title="Not open yet">
					No hostel is set up for applications yet. The admin must complete first-owner setup first.
				</Alert>
			) : null}

			{organizations.data && organizationId ? (
				<form className="mt-8 space-y-5" noValidate onSubmit={handleSubmit}>
					{formError ? <Alert tone="error">{formError}</Alert> : null}
					<HostelPicker
						onOrganizationChange={setPickedOrganizationId}
						onPropertyChange={setPropertyId}
						organizationId={organizationId}
						organizations={items}
						propertyId={propertyId}
					/>

					<TextField
						autoComplete="name"
						error={errors.fullName}
						label="Full name"
						maxLength={120}
						onChange={(event) => setFullName(event.target.value)}
						required
						value={fullName}
					/>
					<TextField
						autoComplete="email"
						error={errors.email}
						inputMode="email"
						label="Email"
						onChange={(event) => setEmail(event.target.value)}
						required
						type="email"
						value={email}
					/>
					<TextField
						autoComplete="new-password"
						error={errors.password}
						hint="At least 8 characters, with a letter and a number."
						label="Password"
						onChange={(event) => setPassword(event.target.value)}
						required
						type="password"
						value={password}
					/>
					<TextField
						autoComplete="new-password"
						error={errors.confirmPassword}
						label="Confirm password"
						onChange={(event) => setConfirmPassword(event.target.value)}
						required
						type="password"
						value={confirmPassword}
					/>

					<fieldset className="space-y-4 border-t border-line pt-5">
						<legend className="pr-3 text-sm font-semibold text-ink/70">About your stay (optional)</legend>
						<ApplicationDetailsFields errors={detailErrors} onChange={setDetails} value={details} />
					</fieldset>

					<Button className="w-full" loading={submitting} size="lg" type="submit">
						Create account and apply
					</Button>
				</form>
			) : null}

			<p className="mt-8 text-center text-sm text-ink/65">
				Already have an account?{" "}
				<Link className="font-semibold text-sage hover:underline" to="/login">
					Sign in
				</Link>
			</p>
		</div>
	);
}
