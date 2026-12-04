import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Alert, Button, TextField } from "../../components/ui/index.tsx";
import { errorMessage } from "../../lib/api.ts";
import { authApi } from "../../lib/services.ts";
import { hasErrors, validateNewPassword, validateToken, type Errors } from "../../lib/validation.ts";

type FieldName = "token" | "newPassword" | "confirmPassword";

export function ResetPasswordPage() {
	const [searchParams] = useSearchParams();
	const [token, setToken] = useState(searchParams.get("token") ?? "");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [errors, setErrors] = useState<Errors<FieldName>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [done, setDone] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<FieldName> = {};
		const checks: Array<[FieldName, string | undefined]> = [
			["token", validateToken(token)],
			["newPassword", validateNewPassword(newPassword)],
			["confirmPassword", confirmPassword === newPassword ? undefined : "Passwords do not match"],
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
			await authApi.resetPassword(token.trim(), newPassword, confirmPassword);
			setDone(true);
		} catch (error) {
			setFormError(errorMessage(error, "Unable to reset password"));
		} finally {
			setSubmitting(false);
		}
	}

	if (done) {
		return (
			<div>
				<h1 className="font-display text-4xl font-semibold">Password updated</h1>
				<Alert className="mt-6" tone="success">
					Your password has been reset. Sign in with your new password.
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
			<h1 className="font-display text-4xl font-semibold">Choose a new password</h1>
			<p className="mt-2 text-sm text-ink/65">Paste your reset token and set a new password.</p>

			<form className="mt-8 space-y-5" noValidate onSubmit={handleSubmit}>
				{formError ? <Alert tone="error">{formError}</Alert> : null}
				<TextField
					className="font-mono"
					error={errors.token}
					label="Reset token"
					onChange={(event) => setToken(event.target.value)}
					required
					spellCheck={false}
					value={token}
				/>
				<TextField
					autoComplete="new-password"
					error={errors.newPassword}
					hint="At least 8 characters."
					label="New password"
					onChange={(event) => setNewPassword(event.target.value)}
					required
					type="password"
					value={newPassword}
				/>
				<TextField
					autoComplete="new-password"
					error={errors.confirmPassword}
					label="Confirm new password"
					onChange={(event) => setConfirmPassword(event.target.value)}
					required
					type="password"
					value={confirmPassword}
				/>
				<Button className="w-full" loading={submitting} size="lg" type="submit">
					Reset password
				</Button>
			</form>

			<p className="mt-8 text-center text-sm text-ink/65">
				<Link className="font-semibold text-sage hover:underline" to="/forgot-password">
					Request a new token
				</Link>
			</p>
		</div>
	);
}
