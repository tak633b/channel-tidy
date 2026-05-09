import { and, eq, gte, sql } from "drizzle-orm";
import type { Credentials, OAuth2Client } from "google-auth-library";
import { google } from "googleapis";
import { db } from "../db/client";
import { oauthTokens, quotaLog } from "../db/schema";
import { decrypt, encrypt } from "./crypto";
import { env } from "./env";

export const DAILY_QUOTA_LIMIT = 10_000;

export class QuotaExceededError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "QuotaExceededError";
	}
}

/**
 * Throws QuotaExceededError if used-today + requiredUnits would exceed the daily limit.
 * Day boundary is midnight in server local time (matches recordQuota's epoch ms).
 */
export function assertQuotaAvailable(
	userId: string,
	requiredUnits: number,
): void {
	const start = new Date();
	start.setHours(0, 0, 0, 0);
	const row = db
		.select({ used: sql<number>`coalesce(sum(${quotaLog.units}), 0)` })
		.from(quotaLog)
		.where(
			and(
				eq(quotaLog.userId, userId),
				gte(quotaLog.occurredAt, start.getTime()),
			),
		)
		.get();
	const used = Number(row?.used ?? 0);
	if (used + requiredUnits > DAILY_QUOTA_LIMIT) {
		throw new QuotaExceededError(
			`daily YouTube quota would be exceeded: used=${used}, need=${requiredUnits}, limit=${DAILY_QUOTA_LIMIT}`,
		);
	}
}

/** Best-effort detection of YouTube subscriptionDuplicate (HTTP 400/403). */
export function isSubscriptionDuplicateError(err: unknown): boolean {
	if (!err) return false;
	const msg =
		err instanceof Error
			? err.message
			: typeof err === "string"
				? err
				: JSON.stringify(err);
	return msg.includes("subscriptionDuplicate");
}

export const SCOPES = [
	"openid",
	"email",
	"profile",
	"https://www.googleapis.com/auth/youtube.readonly",
	"https://www.googleapis.com/auth/youtube.force-ssl",
];

export function getOAuth2Client(): OAuth2Client {
	if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
		throw new Error(
			"GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in .env (see docs/oauth-setup.md)",
		);
	}
	return new google.auth.OAuth2(
		env.GOOGLE_CLIENT_ID,
		env.GOOGLE_CLIENT_SECRET,
		env.GOOGLE_REDIRECT_URI,
	);
}

export function getAuthorizationUrl(state: string): string {
	return getOAuth2Client().generateAuthUrl({
		access_type: "offline",
		prompt: "consent",
		scope: SCOPES,
		state,
	});
}

export interface ExchangedTokens {
	accessToken: string;
	refreshToken: string;
	expiryDate: number;
	scope: string;
}

export async function exchangeCodeForTokens(
	code: string,
): Promise<ExchangedTokens> {
	const client = getOAuth2Client();
	const { tokens } = await client.getToken(code);
	if (!tokens.access_token || !tokens.refresh_token || !tokens.expiry_date) {
		throw new Error(
			"missing access_token / refresh_token / expiry_date from Google token response",
		);
	}
	return {
		accessToken: tokens.access_token,
		refreshToken: tokens.refresh_token,
		expiryDate: tokens.expiry_date,
		scope: tokens.scope ?? SCOPES.join(" "),
	};
}

export interface GoogleUserInfo {
	id: string;
	email: string;
	name?: string;
	picture?: string;
}

export async function fetchGoogleUserInfo(
	accessToken: string,
): Promise<GoogleUserInfo> {
	const client = getOAuth2Client();
	client.setCredentials({ access_token: accessToken });
	const oauth2 = google.oauth2({ version: "v2", auth: client });
	const res = await oauth2.userinfo.get();
	const ui = res.data;
	if (!ui.id || !ui.email) {
		throw new Error("missing id/email from Google userinfo");
	}
	return {
		id: ui.id,
		email: ui.email,
		name: ui.name ?? undefined,
		picture: ui.picture ?? undefined,
	};
}

/** Returns an OAuth2Client for the given user with current credentials. Refreshes the access token if expired (60s buffer). */
export async function getClientForUser(userId: string): Promise<OAuth2Client> {
	const row = db
		.select()
		.from(oauthTokens)
		.where(eq(oauthTokens.userId, userId))
		.get();
	if (!row) throw new Error(`no oauth tokens stored for user ${userId}`);

	const client = getOAuth2Client();
	const accessToken = decrypt(row.encryptedAccessToken);
	const refreshToken = decrypt(row.encryptedRefreshToken);
	client.setCredentials({
		access_token: accessToken,
		refresh_token: refreshToken,
		expiry_date: row.accessTokenExpiresAt,
	});

	if (Date.now() + 60_000 >= row.accessTokenExpiresAt) {
		const { credentials }: { credentials: Credentials } =
			await client.refreshAccessToken();
		if (!credentials.access_token || !credentials.expiry_date) {
			throw new Error(
				"refresh token exchange did not return access_token/expiry_date",
			);
		}
		db.update(oauthTokens)
			.set({
				encryptedAccessToken: encrypt(credentials.access_token),
				accessTokenExpiresAt: credentials.expiry_date,
				updatedAt: Date.now(),
			})
			.where(eq(oauthTokens.userId, userId))
			.run();
		client.setCredentials(credentials);
	}
	return client;
}

export function recordQuota(
	userId: string | null,
	endpoint: string,
	units: number,
): void {
	db.insert(quotaLog)
		.values({ userId, endpoint, units, occurredAt: Date.now() })
		.run();
}
