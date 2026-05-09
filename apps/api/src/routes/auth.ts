import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { db } from "../db/client";
import { oauthTokens, users } from "../db/schema";
import { encrypt } from "../lib/crypto";
import { env } from "../lib/env";
import {
	type AuthedRequest,
	clearSessionCookie,
	createSession,
	destroySession,
	setSessionCookie,
} from "../lib/session";
import {
	exchangeCodeForTokens,
	fetchGoogleUserInfo,
	getAuthorizationUrl,
} from "../lib/youtube";

export const authRouter = Router();

const STATE_COOKIE = "channel_tidy_oauth_state";
const STATE_TTL_MS = 10 * 60 * 1000;

authRouter.get("/google", (_req, res) => {
	try {
		const state = randomBytes(16).toString("hex");
		res.cookie(STATE_COOKIE, state, {
			httpOnly: true,
			sameSite: "lax",
			secure: process.env.NODE_ENV === "production",
			signed: true,
			maxAge: STATE_TTL_MS,
		});
		res.redirect(getAuthorizationUrl(state));
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		res.status(500).json({ error: "oauth_init_failed", detail: msg });
	}
});

authRouter.get("/callback", async (req, res) => {
	const code = req.query.code;
	const state = req.query.state;
	const stateCookie = req.signedCookies?.[STATE_COOKIE];
	if (
		typeof code !== "string" ||
		typeof state !== "string" ||
		typeof stateCookie !== "string" ||
		state !== stateCookie
	) {
		res.status(400).json({ error: "invalid_oauth_callback" });
		return;
	}
	res.clearCookie(STATE_COOKIE);

	try {
		const tokens = await exchangeCodeForTokens(code);
		const ui = await fetchGoogleUserInfo(tokens.accessToken);

		const existing = db
			.select()
			.from(users)
			.where(eq(users.googleId, ui.id))
			.get();
		const now = Date.now();
		let userId: string;
		if (existing) {
			userId = existing.id;
			db.update(users)
				.set({
					email: ui.email,
					displayName: ui.name ?? null,
					pictureUrl: ui.picture ?? null,
					lastLoginAt: now,
				})
				.where(eq(users.id, userId))
				.run();
		} else {
			userId = randomBytes(16).toString("hex");
			db.insert(users)
				.values({
					id: userId,
					googleId: ui.id,
					email: ui.email,
					displayName: ui.name ?? null,
					pictureUrl: ui.picture ?? null,
					createdAt: now,
					lastLoginAt: now,
				})
				.run();
		}

		const tokenRow = {
			userId,
			encryptedAccessToken: encrypt(tokens.accessToken),
			encryptedRefreshToken: encrypt(tokens.refreshToken),
			accessTokenExpiresAt: tokens.expiryDate,
			scope: tokens.scope,
			updatedAt: now,
		};
		db.insert(oauthTokens)
			.values(tokenRow)
			.onConflictDoUpdate({
				target: oauthTokens.userId,
				set: {
					encryptedAccessToken: tokenRow.encryptedAccessToken,
					encryptedRefreshToken: tokenRow.encryptedRefreshToken,
					accessTokenExpiresAt: tokenRow.accessTokenExpiresAt,
					scope: tokenRow.scope,
					updatedAt: tokenRow.updatedAt,
				},
			})
			.run();

		const sessionId = createSession(userId);
		setSessionCookie(res, sessionId);
		res.redirect(`${env.WEB_BASE_URL}/channels`);
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		res.status(500).json({ error: "oauth_callback_failed", detail: msg });
	}
});

authRouter.post("/logout", (req: AuthedRequest, res) => {
	if (req.sessionId) destroySession(req.sessionId);
	clearSessionCookie(res);
	res.json({ ok: true });
});
