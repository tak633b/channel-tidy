import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGO = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;

function getKey(): Buffer {
	const hex = process.env.TOKEN_ENCRYPTION_KEY;
	if (!hex) {
		throw new Error("TOKEN_ENCRYPTION_KEY is not set");
	}
	if (hex.length !== 64 || !/^[0-9a-fA-F]+$/.test(hex)) {
		throw new Error("TOKEN_ENCRYPTION_KEY must be 64 hex chars (32 bytes)");
	}
	return Buffer.from(hex, "hex");
}

/**
 * Encrypt UTF-8 plaintext to base64 of `iv | tag | ciphertext`.
 * Random IV per call so two encryptions of the same plaintext differ.
 */
export function encrypt(plaintext: string): string {
	const iv = randomBytes(IV_LEN);
	const cipher = createCipheriv(ALGO, getKey(), iv);
	const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
	const tag = cipher.getAuthTag();
	return Buffer.concat([iv, tag, ct]).toString("base64");
}

export function decrypt(token: string): string {
	const buf = Buffer.from(token, "base64");
	if (buf.length < IV_LEN + TAG_LEN) {
		throw new Error("ciphertext too short");
	}
	const iv = buf.subarray(0, IV_LEN);
	const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
	const ct = buf.subarray(IV_LEN + TAG_LEN);
	const decipher = createDecipheriv(ALGO, getKey(), iv);
	decipher.setAuthTag(tag);
	return Buffer.concat([decipher.update(ct), decipher.final()]).toString(
		"utf8",
	);
}

export function generateRandomKey(): string {
	return randomBytes(32).toString("hex");
}
