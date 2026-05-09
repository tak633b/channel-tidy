import { eq } from "drizzle-orm";
import { Router } from "express";
import { db } from "../db/client";
import { users } from "../db/schema";
import { type AuthedRequest, requireAuth } from "../lib/session";

export const meRouter = Router();

meRouter.get("/", requireAuth, (req: AuthedRequest, res) => {
	const userId = req.userId;
	if (!userId) {
		res.status(401).json({ error: "unauthorized" });
		return;
	}
	const user = db.select().from(users).where(eq(users.id, userId)).get();
	if (!user) {
		res.status(404).json({ error: "user_not_found" });
		return;
	}
	res.json({
		id: user.id,
		email: user.email,
		displayName: user.displayName,
		pictureUrl: user.pictureUrl,
	});
});
