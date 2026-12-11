import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../auth/useAuth.ts";
import { Alert, Button, TextField } from "../../components/ui/index.tsx";
import { errorMessage, fieldErrorsOf } from "../../lib/api.ts";
import {
	hasErrors,
	validateEmail,
	validateNewPassword,
	validateRequired,
	validateSlugCode,
	type Errors,
} from "../../lib/validation.ts";

type FieldName =
	| "organizationName"
	| "organizationSlug"
	| "fullName"
	| "email"
	| "password"
	| "confirmPassword";

function slugify(value: string): string {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 64);
}

/** A hostel owner starts a free trial: account + hostel business + trial in one step. */
export function SignupPage() {
	const { signupOrganization } = useAuth();
	const navigate = useNavigate();
	const [form, setForm] = useState<Record<FieldName, string>>({
		organizationName: "",
		organizationSlug: "",
		fullName: "",
		email: "",
		password: "",
		confirmPassword: "",
	});
	const [slugTouched, setSlugTouched] = useState(false);
	const [errors, setErrors] = useState<Errors<FieldName>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	function set(field: FieldName, value: string) {
		setForm((previous) => {
			const next = { ...previous, [field]: value };
			if (field === "organizationName" && !slugTouched) {
				next.organizationSlug = slugify(value);
			}
			return next;
		});
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<FieldName> = {};
		const checks: Array<[FieldName, string | undefined]> = [
			["organizationName", validateRequired(form.organizationName, "Hostel business name")],
			["organizationSlug", validateSlugCode(form.organizationSlug, "Web name", 64)],
			["fullName", validateRequired(form.fullName, "Your name")],
			["email", validateEmail(form.email)],
			["password", validateNewPassword(form.password)],
			["confirmPassword", form.confirmPassword === form.password ? undefined : "Passwords do not match"],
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
			await signupOrganization({
				organizationName: form.organizationName.trim(),
				organizationSlug: form.organizationSlug.trim().toLowerCase(),
				fullName: form.fullName.trim(),
				email: form.email.trim(),
				password: form.password,
				confirmPassword: form.confirmPassword,
			});
			navigate("/admin", { replace: true });
		} catch (error) {
			const fields = fieldErrorsOf(error);
			setErrors({
				organizationName: fields.organizationName,
				organizationSlug: fields.organizationSlug,
				fullName: fields.fullName,
				email: fields.email,
				password: fields.password,
				confirmPassword: fields.confirmPassword,
			});
			setFormError(errorMessage(error, "Unable to create your account"));
			setSubmitting(false);
		}
	}

	return (
		<div>
			<h1 className="font-display text-4xl font-semibold">Start your free trial</h1>
			<p className="mt-2 text-sm text-ink/65">
				Set up your hostel business in a minute. Add your hostels, rooms and beds, then take applications and
				payments from your residents.
			</p>

			<form className="mt-8 space-y-5" noValidate onSubmit={handleSubmit}>
				{formError ? <Alert tone="error">{formError}</Alert> : null}

				<TextField
					error={errors.organizationName}
					label="Hostel business name"
					maxLength={120}
					onChange={(event) => set("organizationName", event.target.value)}
					required
					value={form.organizationName}
				/>
				<TextField
					error={errors.organizationSlug}
					hint="Lowercase letters, numbers and hyphens. Must be unique."
					label="Web name"
					maxLength={64}
					onChange={(event) => {
						setSlugTouched(true);
						set("organizationSlug", event.target.value);
					}}
					required
					value={form.organizationSlug}
				/>
				<TextField
					autoComplete="name"
					error={errors.fullName}
					label="Your name"
					maxLength={120}
					onChange={(event) => set("fullName", event.target.value)}
					required
					value={form.fullName}
				/>
				<TextField
					autoComplete="email"
					error={errors.email}
					inputMode="email"
					label="Email"
					onChange={(event) => set("email", event.target.value)}
					required
					type="email"
					value={form.email}
				/>
				<TextField
					autoComplete="new-password"
					error={errors.password}
					hint="At least 8 characters, with a letter and a number."
					label="Password"
					onChange={(event) => set("password", event.target.value)}
					required
					type="password"
					value={form.password}
				/>
				<TextField
					autoComplete="new-password"
					error={errors.confirmPassword}
					label="Confirm password"
					onChange={(event) => set("confirmPassword", event.target.value)}
					required
					type="password"
					value={form.confirmPassword}
				/>

				<Button className="w-full" loading={submitting} size="lg" type="submit">
					Create my hostel workspace
				</Button>
				<p className="text-center text-xs text-ink/55">No card needed. The trial covers one hostel and 20 beds.</p>
			</form>

			<p className="mt-8 text-center text-sm text-ink/65">
				Looking for a bed instead?{" "}
				<Link className="font-semibold text-sage hover:underline" to="/register">
					Apply as a resident
				</Link>
				{" · "}
				<Link className="font-semibold text-sage hover:underline" to="/login">
					Sign in
				</Link>
			</p>
		</div>
	);
}
