import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Alert, Button, TextField } from "../../components/ui/index.tsx";
import { api, errorMessage, fieldErrorsOf } from "../../lib/api.ts";
import {
	hasErrors,
	validateEmail,
	validateNewPassword,
	validateRequired,
	validateSlugCode,
	type Errors,
} from "../../lib/validation.ts";
import type { FirstOwnerResponse } from "../../../shared/types/bootstrap.ts";

type FieldName =
	| "secret"
	| "organizationName"
	| "organizationSlug"
	| "fullName"
	| "email"
	| "password"
	| "confirmPassword";

/** Local-only helper for creating the very first organization and owner. */
export function BootstrapPage() {
	const [form, setForm] = useState<Record<FieldName, string>>({
		secret: "",
		organizationName: "",
		organizationSlug: "",
		fullName: "",
		email: "",
		password: "",
		confirmPassword: "",
	});
	const [errors, setErrors] = useState<Errors<FieldName>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [result, setResult] = useState<FirstOwnerResponse | null>(null);
	const [submitting, setSubmitting] = useState(false);

	function set(field: FieldName, value: string) {
		setForm((previous) => ({ ...previous, [field]: value }));
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<FieldName> = {};
		const checks: Array<[FieldName, string | undefined]> = [
			["secret", form.secret ? undefined : "Bootstrap secret is required"],
			["organizationName", validateRequired(form.organizationName, "Organization name")],
			["organizationSlug", validateSlugCode(form.organizationSlug, "Slug", 64)],
			["fullName", validateRequired(form.fullName, "Full name")],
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
			const created = await api.post<FirstOwnerResponse>("/api/bootstrap/first-owner", {
				secret: form.secret,
				organizationName: form.organizationName.trim(),
				organizationSlug: form.organizationSlug.trim().toLowerCase(),
				fullName: form.fullName.trim(),
				email: form.email.trim(),
				password: form.password,
				confirmPassword: form.confirmPassword,
			});
			setResult(created);
		} catch (caught) {
			const fields = fieldErrorsOf(caught);
			setErrors({
				organizationName: fields.organizationName,
				organizationSlug: fields.organizationSlug,
				fullName: fields.fullName,
				email: fields.email,
				password: fields.password,
				confirmPassword: fields.confirmPassword,
			});
			setFormError(errorMessage(caught, "Bootstrap failed"));
		} finally {
			setSubmitting(false);
		}
	}

	if (result) {
		return (
			<div>
				<h1 className="font-display text-4xl font-semibold">Organization created</h1>
				<Alert className="mt-6" tone="success">
					{result.message} <strong>{result.organization.name}</strong> is ready, with {result.user.email} as owner.
				</Alert>
				<Link
					className="mt-8 inline-flex rounded-full bg-sage px-6 py-3 text-sm font-semibold text-white hover:bg-sage-deep"
					to="/login"
				>
					Continue to sign in
				</Link>
			</div>
		);
	}

	return (
		<div>
			<h1 className="font-display text-4xl font-semibold">First owner setup</h1>
			<p className="mt-2 text-sm text-ink/65">
				Creates the first organization and its owner. Needs the Worker’s{" "}
				<code>BOOTSTRAP_SECRET</code> (from <code>.dev.vars</code> locally, or the Cloudflare Worker
				secret in production). Only works while no organization exists.
			</p>
			<form className="mt-8 space-y-4" noValidate onSubmit={handleSubmit}>
				{formError ? <Alert tone="error">{formError}</Alert> : null}
				<TextField autoComplete="off" error={errors.secret} label="Bootstrap secret" onChange={(e) => set("secret", e.target.value)} required type="password" value={form.secret} />
				<TextField error={errors.organizationName} label="Organization name" onChange={(e) => set("organizationName", e.target.value)} required value={form.organizationName} />
				<TextField error={errors.organizationSlug} hint="Lowercase letters, numbers, hyphens." label="Organization slug" onChange={(e) => set("organizationSlug", e.target.value)} required value={form.organizationSlug} />
				<TextField autoComplete="name" error={errors.fullName} label="Owner full name" onChange={(e) => set("fullName", e.target.value)} required value={form.fullName} />
				<TextField autoComplete="email" error={errors.email} label="Owner email" onChange={(e) => set("email", e.target.value)} required type="email" value={form.email} />
				<TextField autoComplete="new-password" error={errors.password} label="Password" onChange={(e) => set("password", e.target.value)} required type="password" value={form.password} />
				<TextField autoComplete="new-password" error={errors.confirmPassword} label="Confirm password" onChange={(e) => set("confirmPassword", e.target.value)} required type="password" value={form.confirmPassword} />
				<Button className="w-full" loading={submitting} size="lg" type="submit">
					Create organization
				</Button>
			</form>
		</div>
	);
}
