import type { AppEnvironmentName } from "../config/auth.ts";
import { ServiceUnavailableError } from "../lib/errors.ts";

export type EmailKind = "email_verification" | "password_reset";

export type OutboundEmail = {
	id: string;
	to: string;
	kind: EmailKind;
	subject: string;
	/** Raw token for local/test delivery only. Never log in production paths. */
	token: string;
	createdAt: string;
};

export type EmailProvider = {
	send(message: Omit<OutboundEmail, "id" | "createdAt">): Promise<void>;
};

/**
 * In-memory outbox for development and automated tests.
 * Not shared across Worker isolates. Never use as production delivery.
 */
const localOutbox: OutboundEmail[] = [];

export function clearLocalEmailOutbox(): void {
	localOutbox.length = 0;
}

export function getLocalEmailOutbox(): readonly OutboundEmail[] {
	return localOutbox;
}

export function findLatestLocalEmail(
	to: string,
	kind: EmailKind,
): OutboundEmail | undefined {
	for (let i = localOutbox.length - 1; i >= 0; i -= 1) {
		const message = localOutbox[i];
		if (message.to === to && message.kind === kind) {
			return message;
		}
	}
	return undefined;
}

export class LocalEmailProvider implements EmailProvider {
	async send(message: Omit<OutboundEmail, "id" | "createdAt">): Promise<void> {
		localOutbox.push({
			id: crypto.randomUUID(),
			to: message.to,
			kind: message.kind,
			subject: message.subject,
			token: message.token,
			createdAt: new Date().toISOString(),
		});
	}
}

/**
 * Production stub: requires a real provider integration before deploy.
 * Throws rather than pretending mail was delivered.
 */
export class UnconfiguredEmailProvider implements EmailProvider {
	async send(): Promise<void> {
		throw new ServiceUnavailableError(
			"Email provider is not configured. Set a production email provider before enabling remote auth mail.",
		);
	}
}

export function createEmailProvider(appEnv: AppEnvironmentName): EmailProvider {
	if (appEnv === "production") {
		return new UnconfiguredEmailProvider();
	}
	return new LocalEmailProvider();
}

export async function sendVerificationEmail(
	provider: EmailProvider,
	to: string,
	token: string,
): Promise<void> {
	await provider.send({
		to,
		kind: "email_verification",
		subject: "Verify your StayNest email",
		token,
	});
}

export async function sendPasswordResetEmail(
	provider: EmailProvider,
	to: string,
	token: string,
): Promise<void> {
	await provider.send({
		to,
		kind: "password_reset",
		subject: "Reset your StayNest password",
		token,
	});
}
