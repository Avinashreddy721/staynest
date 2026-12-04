import { AUTH_TOKEN_BYTES } from "../config/auth.ts";

const textEncoder = new TextEncoder();

export function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
	const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	let hex = "";
	for (const byte of view) {
		hex += byte.toString(16).padStart(2, "0");
	}
	return hex;
}

export function hexToBytes(hex: string): Uint8Array {
	if (hex.length % 2 !== 0) {
		throw new Error("invalid hex length");
	}
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i += 1) {
		bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	}
	return bytes;
}

/** Cryptographically random URL-safe token as lowercase hex. */
export function generateToken(byteLength = AUTH_TOKEN_BYTES): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return bytesToHex(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(value));
	return bytesToHex(digest);
}

/**
 * Constant-time string comparison via SHA-256 digests.
 * Avoids leaking length through early exits on mismatched sizes.
 */
export async function timingSafeEqualString(a: string, b: string): Promise<boolean> {
	const [left, right] = await Promise.all([
		crypto.subtle.digest("SHA-256", textEncoder.encode(a)),
		crypto.subtle.digest("SHA-256", textEncoder.encode(b)),
	]);
	return crypto.subtle.timingSafeEqual(left, right);
}

export function nowIso(): string {
	return new Date().toISOString();
}

export function addSecondsIso(seconds: number, from = new Date()): string {
	return new Date(from.getTime() + seconds * 1000).toISOString();
}
