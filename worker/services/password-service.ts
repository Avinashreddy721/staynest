import {
	PASSWORD_ALGORITHM_V1,
	PASSWORD_MAX_LENGTH,
	PASSWORD_MIN_LENGTH,
	PASSWORD_PARAMS_V1,
} from "../config/auth.ts";
import { bytesToHex, hexToBytes, timingSafeEqualString } from "../lib/crypto.ts";
import { ValidationAppError } from "../lib/errors.ts";

const textEncoder = new TextEncoder();

export type PasswordAlgorithmId = typeof PASSWORD_ALGORITHM_V1;

type PasswordAlgorithmConfig = {
	id: PasswordAlgorithmId;
	iterations: number;
	hash: "SHA-256";
	saltBytes: number;
	derivedKeyBits: number;
};

const algorithms: Record<string, PasswordAlgorithmConfig> = {
	[PASSWORD_ALGORITHM_V1]: {
		id: PASSWORD_ALGORITHM_V1,
		iterations: PASSWORD_PARAMS_V1.iterations,
		hash: PASSWORD_PARAMS_V1.hash,
		saltBytes: PASSWORD_PARAMS_V1.saltBytes,
		derivedKeyBits: PASSWORD_PARAMS_V1.derivedKeyBits,
	},
};

export type PasswordRecord = {
	passwordHash: string;
	passwordAlgorithm: string;
};

/** Stored format: `<saltHex>$<derivedKeyHex>` */
function encodeStoredHash(saltHex: string, derivedHex: string): string {
	return `${saltHex}$${derivedHex}`;
}

function decodeStoredHash(stored: string): { saltHex: string; derivedHex: string } | null {
	const parts = stored.split("$");
	if (parts.length !== 2 || parts[0].length === 0 || parts[1].length === 0) {
		return null;
	}
	return { saltHex: parts[0], derivedHex: parts[1] };
}

export function validatePasswordPolicy(password: string): void {
	if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
		throw new ValidationAppError(
			`Password must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters`,
		);
	}
	if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
		throw new ValidationAppError("Password must include at least one letter and one number");
	}
}

async function deriveKey(
	password: string,
	salt: Uint8Array,
	config: PasswordAlgorithmConfig,
): Promise<ArrayBuffer> {
	const baseKey = await crypto.subtle.importKey(
		"raw",
		textEncoder.encode(password),
		"PBKDF2",
		false,
		["deriveBits"],
	);

	return crypto.subtle.deriveBits(
		{
			name: "PBKDF2",
			hash: config.hash,
			salt,
			iterations: config.iterations,
		},
		baseKey,
		config.derivedKeyBits,
	);
}

export async function hashPassword(password: string): Promise<PasswordRecord> {
	validatePasswordPolicy(password);
	const config = algorithms[PASSWORD_ALGORITHM_V1];
	const salt = new Uint8Array(config.saltBytes);
	crypto.getRandomValues(salt);
	const derived = await deriveKey(password, salt, config);
	return {
		passwordHash: encodeStoredHash(bytesToHex(salt), bytesToHex(derived)),
		passwordAlgorithm: config.id,
	};
}

export async function verifyPassword(
	password: string,
	record: PasswordRecord,
): Promise<boolean> {
	const config = algorithms[record.passwordAlgorithm];
	if (!config) {
		return false;
	}
	const decoded = decodeStoredHash(record.passwordHash);
	if (!decoded) {
		return false;
	}

	let salt: Uint8Array;
	try {
		salt = hexToBytes(decoded.saltHex);
	} catch {
		return false;
	}

	const derived = await deriveKey(password, salt, config);
	const derivedHex = bytesToHex(derived);
	return timingSafeEqualString(derivedHex, decoded.derivedHex);
}

/**
 * True when the stored algorithm is older than the current write algorithm.
 * Login can re-hash with the current version after a successful verify.
 */
export function needsPasswordRehash(passwordAlgorithm: string): boolean {
	return passwordAlgorithm !== PASSWORD_ALGORITHM_V1;
}

export function currentPasswordAlgorithm(): PasswordAlgorithmId {
	return PASSWORD_ALGORITHM_V1;
}
