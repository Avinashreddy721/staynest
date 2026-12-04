import { describe, expect, it } from "vitest";
import {
	currentPasswordAlgorithm,
	hashPassword,
	needsPasswordRehash,
	validatePasswordPolicy,
	verifyPassword,
} from "../worker/services/password-service.ts";

describe("password service", () => {
	it("hashes and verifies with PBKDF2 metadata", async () => {
		const record = await hashPassword("Password1");
		expect(record.passwordAlgorithm).toBe(currentPasswordAlgorithm());
		expect(record.passwordHash.includes("$")).toBe(true);
		expect(await verifyPassword("Password1", record)).toBe(true);
		expect(await verifyPassword("Password2", record)).toBe(false);
		expect(needsPasswordRehash(record.passwordAlgorithm)).toBe(false);
	});

	it("enforces password policy", () => {
		expect(() => validatePasswordPolicy("short1")).toThrow();
		expect(() => validatePasswordPolicy("PasswordOnly")).toThrow();
		expect(() => validatePasswordPolicy("12345678")).toThrow();
		expect(() => validatePasswordPolicy("Password1")).not.toThrow();
	});
});
