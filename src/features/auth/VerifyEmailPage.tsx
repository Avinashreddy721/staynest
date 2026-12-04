import { useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useAuth } from "../../auth/useAuth.ts";
import { Alert, Button, TextField } from "../../components/ui/index.tsx";
import { errorMessage } from "../../lib/api.ts";
import { authApi, devApi } from "../../lib/services.ts";
import { validateEmail, validateToken } from "../../lib/validation.ts";

export function VerifyEmailPage() {
	const [searchParams] = useSearchParams();
	const location = useLocation();
	const { user, refresh } = useAuth();
	const justRegistered = (location.state as { registered?: boolean } | null)?.registered === true;

	const [token, setToken] = useState(searchParams.get("token") ?? "");
	const [tokenError, setTokenError] = useState<string | undefined>();
	const [verifying, setVerifying] = useState(false);
	const [verified, setVerified] = useState(false);
	const [verifyError, setVerifyError] = useState<string | null>(null);

	const [email, setEmail] = useState(searchParams.get("email") ?? user?.email ?? "");
	const [emailError, setEmailError] = useState<string | undefined>();
	const [resending, setResending] = useState(false);
	const [resendMessage, setResendMessage] = useState<string | null>(null);
	const [resendError, setResendError] = useState<string | null>(null);

	async function handleVerify(event: FormEvent) {
		event.preventDefault();
		const problem = validateToken(token);
		setTokenError(problem);
		setVerifyError(null);
		if (problem) {
			return;
		}
		setVerifying(true);
		try {
			await authApi.verifyEmail(token.trim());
			setVerified(true);
			if (user) {
				await refresh().catch(() => null);
			}
		} catch (error) {
			setVerifyError(errorMessage(error, "Verification failed"));
		} finally {
			setVerifying(false);
		}
	}

	async function handleResend(event: FormEvent) {
		event.preventDefault();
		const problem = validateEmail(email);
		setEmailError(problem);
		setResendMessage(null);
		setResendError(null);
		if (problem) {
			return;
		}
		setResending(true);
		try {
			const result = await authApi.resendVerification(email.trim());
			setResendMessage(result.message);
		} catch (error) {
			setResendError(errorMessage(error, "Unable to resend"));
		} finally {
			setResending(false);
		}
	}

	if (verified) {
		return (
			<div>
				<h1 className="font-display text-4xl font-semibold">Email verified</h1>
				<Alert className="mt-6" tone="success">
					Thanks. Your email address is confirmed.
				</Alert>
				<Link
					className="mt-8 inline-flex rounded-full bg-sage px-6 py-3 text-sm font-semibold text-white hover:bg-sage-deep"
					to={user ? "/app" : "/login"}
				>
					{user ? "Continue" : "Continue to sign in"}
				</Link>
			</div>
		);
	}

	return (
		<div>
			<h1 className="font-display text-4xl font-semibold">Verify your email</h1>
			<p className="mt-2 text-sm text-ink/65">
				{justRegistered
					? "Your account is created and your application has been submitted. Enter the verification token we emailed you."
					: "Enter the verification token from your email."}
			</p>

			<Alert className="mt-6" tone="info" title="Local development">
				In development, email is not sent. Use “Load local token” after register/resend, or paste a
				token from <code className="font-mono text-xs">GET /api/dev/email-outbox</code>. Production
				requires a real email provider.
			</Alert>

			<form className="mt-6 space-y-5" noValidate onSubmit={handleVerify}>
				{verifyError ? <Alert tone="error">{verifyError}</Alert> : null}
				<TextField
					autoComplete="one-time-code"
					className="font-mono"
					error={tokenError}
					label="Verification token"
					onChange={(event) => setToken(event.target.value)}
					required
					spellCheck={false}
					value={token}
				/>
				<div className="flex flex-col gap-3 sm:flex-row">
					<Button className="w-full" loading={verifying} size="lg" type="submit">
						Verify email
					</Button>
					<Button
						className="w-full"
						size="lg"
						type="button"
						variant="secondary"
						onClick={async () => {
							setVerifyError(null);
							try {
								const outbox = await devApi.emailOutbox(
									email.trim() || undefined,
									"email_verification",
								);
								const latest = outbox.items[0];
								if (!latest) {
									setVerifyError("No local verification email found yet. Register or resend first.");
									return;
								}
								setToken(latest.token);
							} catch (error) {
								setVerifyError(errorMessage(error, "Local outbox unavailable"));
							}
						}}
					>
						Load local token
					</Button>
				</div>
			</form>

			<div className="mt-10 border-t border-line pt-8">
				<h2 className="font-display text-xl font-semibold">Need a new token?</h2>
				<form className="mt-4 space-y-4" noValidate onSubmit={handleResend}>
					{resendMessage ? <Alert tone="success">{resendMessage}</Alert> : null}
					{resendError ? <Alert tone="error">{resendError}</Alert> : null}
					<TextField
						autoComplete="email"
						error={emailError}
						label="Email"
						onChange={(event) => setEmail(event.target.value)}
						type="email"
						value={email}
					/>
					<Button className="w-full" loading={resending} type="submit" variant="secondary">
						Resend verification
					</Button>
				</form>
			</div>

			<p className="mt-8 text-center text-sm text-ink/65">
				<Link className="font-semibold text-sage hover:underline" to={user ? "/app" : "/login"}>
					{user ? "Skip for now" : "Back to sign in"}
				</Link>
			</p>
		</div>
	);
}
