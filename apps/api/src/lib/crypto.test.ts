import { beforeAll, describe, expect, it } from "vitest";
import { decrypt, encrypt, generateRandomKey } from "./crypto";

describe("crypto AES-256-GCM", () => {
	beforeAll(() => {
		process.env.TOKEN_ENCRYPTION_KEY = generateRandomKey();
	});

	it("round-trips UTF-8 plaintext", () => {
		const pt = "ya29.sample-access-token-with-日本語-and-emoji-🔐";
		const ct = encrypt(pt);
		expect(decrypt(ct)).toBe(pt);
	});

	it("produces different ciphertext for same plaintext (random IV)", () => {
		const pt = "the-same-plaintext";
		expect(encrypt(pt)).not.toBe(encrypt(pt));
	});

	it("rejects ciphertext that is too short", () => {
		expect(() => decrypt("AAAA")).toThrow();
	});

	it("rejects tampered ciphertext via auth tag", () => {
		const pt = "tamper-test";
		const ct = encrypt(pt);
		const buf = Buffer.from(ct, "base64");
		const tail = buf.length - 1;
		const last = buf[tail];
		if (typeof last === "number") {
			buf[tail] = last ^ 1;
		}
		const tampered = buf.toString("base64");
		expect(() => decrypt(tampered)).toThrow();
	});

	it("rejects missing key", () => {
		const original = process.env.TOKEN_ENCRYPTION_KEY;
		process.env.TOKEN_ENCRYPTION_KEY = "";
		try {
			expect(() => encrypt("x")).toThrow();
		} finally {
			process.env.TOKEN_ENCRYPTION_KEY = original;
		}
	});

	it("rejects malformed key", () => {
		const original = process.env.TOKEN_ENCRYPTION_KEY;
		process.env.TOKEN_ENCRYPTION_KEY = "not-hex-at-all";
		try {
			expect(() => encrypt("x")).toThrow();
		} finally {
			process.env.TOKEN_ENCRYPTION_KEY = original;
		}
	});
});
