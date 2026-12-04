import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Alert, Button, TextField } from "../../components/ui/index.tsx";
import { errorMessage } from "../../lib/api.ts";
import { authApi } from "../../lib/services.ts";
import { validateEmail } from "../../lib/validation.ts";

export function ForgotPasswordPage() {
	const [email, setEmail] = useState("");
	const [emailError, setEmailError] = useState<string | undefined>();
	const [submitting, setSubmitting] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const problem = validateEmail(email);
		setEmailError(problem);
		setError(null);
		if (problem) {
			return;
		}
		setSubmitting(true);
		try {
			const result = await authApi.forgotPassword(email.trim());
			setMessage(result.message);
		} catch (caught) {
			setError(errorMessage(caught, "Unable to send reset link"));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<div>
			<h1 className="font-display text-4xl font-semibold">Reset your password</h1>
			<p className="mt-2 text-sm text-ink/65">
				Enter your email and we’ll send a reset token if an account exists.
			</p>

			{message ? (
				<div className="mt-8 space-y-5">
					<Alert tone="success">{message}</Alert>
					<Alert tone="info" title="Local development">
						The reset token is held in the Worker’s in-memory email outbox in development. Paste it on
						the next screen.
					</Alert>
					<Link
						className="inline-flex rounded-full bg-sage px-6 py-3 text-sm font-semibold text-white hover:bg-sage-deep"
						to="/reset-password"
					>
						I have a token
					</Link>
				</div>
			) : (
				<form className="mt-8 space-y-5" noValidate onSubmit={handleSubmit}>
					{error ? <Alert tone="error">{error}</Alert> : null}
					<TextField
						autoComplete="email"
						error={emailError}
						label="Email"
						onChange={(event) => setEmail(event.target.value)}
						required
						type="email"
						value={email}
					/>
					<Button className="w-full" loading={submitting} size="lg" type="submit">
						Send reset token
					</Button>
				</form>
			)}

			<p className="mt-8 text-center text-sm text-ink/65">
				<Link className="font-semibold text-sage hover:underline" to="/login">
					Back to sign in
				</Link>
			</p>
		</div>
	);
}
