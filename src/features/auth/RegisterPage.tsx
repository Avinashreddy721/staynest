import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../../auth/useAuth.ts";
import {
	Alert,
	Button,
	LoadingBlock,
	SelectField,
	TextField,
} from "../../components/ui/index.tsx";
import { errorMessage, fieldErrorsOf } from "../../lib/api.ts";
import { genderLabel } from "../../lib/format.ts";
import { publicApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import {
	hasErrors,
	validateEmail,
	validateNewPassword,
	validateRequired,
	type Errors,
} from "../../lib/validation.ts";

type FieldName = "fullName" | "email" | "password" | "confirmPassword" | "organizationId";

export function RegisterPage() {
	const { register } = useAuth();
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const organizations = useResource(() => publicApi.organizations(50), []);

	const [fullName, setFullName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [selectedOrganizationId, setSelectedOrganizationId] = useState(searchParams.get("org") ?? "");
	const [propertyId, setPropertyId] = useState("");
	const [errors, setErrors] = useState<Errors<FieldName>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	const items = organizations.data?.items ?? [];
	// Fall back to the only organization when there is exactly one.
	const organizationId = selectedOrganizationId || (items.length === 1 ? items[0].id : "");
	const selectedOrganization = items.find((item) => item.id === organizationId);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<FieldName> = {};
		const checks: Array<[FieldName, string | undefined]> = [
			["fullName", validateRequired(fullName, "Full name")],
			["email", validateEmail(email)],
			["organizationId", organizationId ? undefined : "Choose a hostel"],
			["password", validateNewPassword(password)],
			["confirmPassword", confirmPassword === password ? undefined : "Passwords do not match"],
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

		setSubmitting(true);
		try {
			await register({
				fullName: fullName.trim(),
				email: email.trim(),
				password,
				confirmPassword,
				organizationId,
				requestedPropertyId: propertyId || null,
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
				organizationId: serverFields.organizationId,
			});
			setFormError(errorMessage(error, "Unable to register"));
			setSubmitting(false);
		}
	}

	return (
		<div>
			<h1 className="font-display text-4xl font-semibold">Apply for a bed</h1>
			<p className="mt-2 text-sm text-ink/65">
				Create your account and send an application to the hostel. The team reviews it and assigns
				your room.
			</p>

			{organizations.loading && !organizations.data ? (
				<div className="mt-8">
					<LoadingBlock label="Loading hostels" />
				</div>
			) : null}

			{organizations.error && !organizations.data ? (
				<Alert className="mt-8" tone="error">
					We couldn’t load the list of hostels. {errorMessage(organizations.error)}{" "}
					<button className="font-semibold underline" onClick={organizations.reload} type="button">
						Retry
					</button>
				</Alert>
			) : null}

			{organizations.data ? (
				<form className="mt-8 space-y-5" noValidate onSubmit={handleSubmit}>
					{formError ? <Alert tone="error">{formError}</Alert> : null}

					<SelectField
						error={errors.organizationId}
						label="Hostel"
						onChange={(event) => {
							setSelectedOrganizationId(event.target.value);
							setPropertyId("");
						}}
						required
						value={organizationId}
					>
						<option value="">Select a hostel…</option>
						{items.map((item) => (
							<option key={item.id} value={item.id}>
								{item.name}
								{item.city ? ` · ${item.city}` : ""}
							</option>
						))}
					</SelectField>

					{selectedOrganization && selectedOrganization.properties.length > 0 ? (
						<SelectField
							hint="Optional. You can leave this open and let the team decide."
							label="Preferred property"
							onChange={(event) => setPropertyId(event.target.value)}
							value={propertyId}
						>
							<option value="">No preference</option>
							{selectedOrganization.properties.map((property) => (
								<option key={property.id} value={property.id}>
									{property.name} · {genderLabel(property.accommodationGender)}
									{property.city ? ` · ${property.city}` : ""}
								</option>
							))}
						</SelectField>
					) : null}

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
						hint="At least 8 characters."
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
