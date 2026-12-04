import { useState, type FormEvent } from "react";
import { errorMessage } from "../lib/api.ts";
import { authApi } from "../lib/services.ts";
import { hasErrors, validateNewPassword, type Errors } from "../lib/validation.ts";
import { Alert, Button, Card, SectionTitle, TextField } from "./ui/index.tsx";

type FieldName = "currentPassword" | "newPassword" | "confirmPassword";

export function ChangePasswordCard() {
	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [errors, setErrors] = useState<Errors<FieldName>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [success, setSuccess] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<FieldName> = {};
		const checks: Array<[FieldName, string | undefined]> = [
			["currentPassword", currentPassword ? undefined : "Enter your current password"],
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
		setSuccess(null);
		if (hasErrors(next)) {
			return;
		}
		setSubmitting(true);
		try {
			const result = await authApi.changePassword(currentPassword, newPassword, confirmPassword);
			setSuccess(`${result.message}. Your other sessions were signed out.`);
			setCurrentPassword("");
			setNewPassword("");
			setConfirmPassword("");
		} catch (error) {
			setFormError(errorMessage(error, "Unable to change password"));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Card>
			<SectionTitle>Change password</SectionTitle>
			<form className="max-w-md space-y-4" noValidate onSubmit={handleSubmit}>
				{success ? <Alert tone="success">{success}</Alert> : null}
				{formError ? <Alert tone="error">{formError}</Alert> : null}
				<TextField
					autoComplete="current-password"
					error={errors.currentPassword}
					label="Current password"
					onChange={(event) => setCurrentPassword(event.target.value)}
					type="password"
					value={currentPassword}
				/>
				<TextField
					autoComplete="new-password"
					error={errors.newPassword}
					hint="At least 8 characters."
					label="New password"
					onChange={(event) => setNewPassword(event.target.value)}
					type="password"
					value={newPassword}
				/>
				<TextField
					autoComplete="new-password"
					error={errors.confirmPassword}
					label="Confirm new password"
					onChange={(event) => setConfirmPassword(event.target.value)}
					type="password"
					value={confirmPassword}
				/>
				<Button loading={submitting} type="submit">
					Update password
				</Button>
			</form>
		</Card>
	);
}
