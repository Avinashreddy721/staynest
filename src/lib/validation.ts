export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_PATTERN = /^[a-z0-9-]+$/;

export type Errors<K extends string = string> = Partial<Record<K, string>>;

export function hasErrors(errors: Errors): boolean {
	return Object.keys(errors).length > 0;
}

export function validateEmail(value: string): string | undefined {
	const trimmed = value.trim();
	if (!trimmed) {
		return "Email is required";
	}
	if (trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
		return "Enter a valid email address";
	}
	return undefined;
}

export function validateNewPassword(value: string): string | undefined {
	if (value.length < PASSWORD_MIN_LENGTH) {
		return `Use at least ${PASSWORD_MIN_LENGTH} characters`;
	}
	if (value.length > PASSWORD_MAX_LENGTH) {
		return `Use at most ${PASSWORD_MAX_LENGTH} characters`;
	}
	return undefined;
}

export function validateRequired(value: string, label: string, max = 120): string | undefined {
	const trimmed = value.trim();
	if (!trimmed) {
		return `${label} is required`;
	}
	if (trimmed.length > max) {
		return `${label} must be ${max} characters or fewer`;
	}
	return undefined;
}

export function validateMax(value: string, label: string, max: number): string | undefined {
	return value.trim().length > max ? `${label} must be ${max} characters or fewer` : undefined;
}

export function validateSlugCode(value: string, label: string, max: number): string | undefined {
	const trimmed = value.trim().toLowerCase();
	if (!trimmed) {
		return `${label} is required`;
	}
	if (trimmed.length > max) {
		return `${label} must be ${max} characters or fewer`;
	}
	if (!SLUG_PATTERN.test(trimmed)) {
		return "Use lowercase letters, numbers, and hyphens";
	}
	return undefined;
}

export function validateToken(value: string): string | undefined {
	const trimmed = value.trim();
	if (!trimmed) {
		return "Token is required";
	}
	if (trimmed.length < 32 || trimmed.length > 128) {
		return "Tokens are 32–128 characters. Paste the full value.";
	}
	return undefined;
}

export function validateIsoDate(value: string, label: string): string | undefined {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		return `${label} is required`;
	}
	return undefined;
}
