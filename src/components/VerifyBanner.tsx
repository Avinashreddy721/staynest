import { Link } from "react-router";
import { useAuth } from "../auth/useAuth.ts";
import { Alert } from "./ui/index.tsx";

/** Shown inside workspaces while the signed-in user's email is unverified. */
export function VerifyBanner() {
	const { user } = useAuth();
	if (!user || user.emailVerified) {
		return null;
	}
	return (
		<Alert className="mb-6" tone="warning" title="Verify your email">
			We sent a verification token to {user.email}.{" "}
			<Link
				className="font-semibold underline"
				to={`/verify-email?email=${encodeURIComponent(user.email)}`}
			>
				Enter your token
			</Link>
			.
		</Alert>
	);
}
