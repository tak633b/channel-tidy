import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { db } from "../db/client";
import { sessions } from "../db/schema";

export const SESSION_COOKIE = "channel_tidy_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthedRequest extends Request {
	userId?: string;
	sessionId?: string;
}

export function createSession(userId: string): string {
	const id = randomBytes(32).toString("hex");
	const now = Date.now();
	db.insert(sessions)
		.values({
			id,
			userId,
			expiresAt: now + SESSION_TTL_MS,
			createdAt: now,
		})
		.run();
	return id;
}

export function destroySession(id: string): void {
	db.delete(sessions).where(eq(sessions.id, id)).run();
}

export function sessionMiddleware(
	req: AuthedRequest,
	_res: Response,
	next: NextFunction,
): void {
	const cookieValue = req.signedCookies?.[SESSION_COOKIE];
	if (typeof cookieValue === "string" && cookieValue.length > 0) {
		const row = db
			.select()
			.from(sessions)
			.where(eq(sessions.id, cookieValue))
			.get();
		if (row && row.expiresAt > Date.now()) {
			req.userId = row.userId;
			req.sessionId = row.id;
		}
	}
	next();
}

export function requireAuth(
	req: AuthedRequest,
	res: Response,
	next: NextFunction,
): void {
	if (!req.userId) {
		res.status(401).json({ error: "unauthorized" });
		return;
	}
	next();
}

export function setSessionCookie(res: Response, sessionId: string): void {
	res.cookie(SESSION_COOKIE, sessionId, {
		httpOnly: true,
		sameSite: "lax",
		secure: process.env.NODE_ENV === "production",
		signed: true,
		maxAge: SESSION_TTL_MS,
	});
}

export function clearSessionCookie(res: Response): void {
	res.clearCookie(SESSION_COOKIE);
}
