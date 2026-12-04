import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { homePathFor } from "../../auth/roles.ts";
import { useAuth } from "../../auth/useAuth.ts";
import { Alert, Button, TextField } from "../../components/ui/index.tsx";
import { errorMessage } from "../../lib/api.ts";
import { hasErrors, validateEmail, type Errors } from "../../lib/validation.ts";

export function LoginPage() {
	const { login } = useAuth();
	const navigate = useNavigate();
	const location = useLocation();
	const from = (location.state as { from?: string } | null)?.from;

	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [errors, setErrors] = useState<Errors<"email" | "password">>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<"email" | "password"> = {
			email: validateEmail(email),
			password: password ? undefined : "Password is required",
		};
		for (const key of Object.keys(next) as Array<keyof typeof next>) {
			if (!next[key]) {
				delete next[key];
			}
		}
		setErrors(next);
		setFormError(null);
		if (hasErrors(next)) {
			return;
		}

		setSubmitting(true);
		try {
			const user = await login(email.trim(), password);
			const destination = from && from !== "/login" ? from : homePathFor(user.memberships);
			navigate(destination, { replace: true });
		} catch (error) {
			setFormError(errorMessage(error, "Unable to sign in"));
			setSubmitting(false);
		}
	}

	return (
		<div>
			<h1 className="font-display text-4xl font-semibold">Welcome back</h1>
			<p className="mt-2 text-sm text-ink/65">Sign in to your StayNest account.</p>

			<form className="mt-8 space-y-5" noValidate onSubmit={handleSubmit}>
				{formError ? <Alert tone="error">{formError}</Alert> : null}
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
					autoComplete="current-password"
					error={errors.password}
					label="Password"
					onChange={(event) => setPassword(event.target.value)}
					required
					type="password"
					value={password}
				/>
				<div className="flex justify-end">
					<Link className="text-sm font-semibold text-sage hover:underline" to="/forgot-password">
						Forgot password?
					</Link>
				</div>
				<Button className="w-full" loading={submitting} size="lg" type="submit">
					Sign in
				</Button>
			</form>

			<p className="mt-8 text-center text-sm text-ink/65">
				New here?{" "}
				<Link className="font-semibold text-sage hover:underline" to="/register">
					Apply for a bed
				</Link>
			</p>
		</div>
	);
}
