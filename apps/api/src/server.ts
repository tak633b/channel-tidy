import cookieParser from "cookie-parser";
import express, { type Request, type Response } from "express";
import { env } from "./lib/env";
import { sessionMiddleware } from "./lib/session";
import { authRouter } from "./routes/auth";
import { importRouter } from "./routes/import";
import { llmSettingsRouter } from "./routes/llm-settings";
import { meRouter } from "./routes/me";
import { subscriptionsRouter } from "./routes/subscriptions";
import { suggestionsRouter } from "./routes/suggestions";

const app = express();
app.use(express.json());

if (!env.SESSION_SECRET) {
	throw new Error(
		"SESSION_SECRET must be set in .env (32+ chars). Run: openssl rand -hex 32",
	);
}
app.use(cookieParser(env.SESSION_SECRET));
app.use(sessionMiddleware);

app.get("/healthz", (_req: Request, res: Response) => {
	res.json({ ok: true, service: "channel-tidy-api", version: "0.1.0" });
});

app.use("/auth", authRouter);
app.use("/api/me", meRouter);
app.use("/api/me/subscriptions", subscriptionsRouter);
app.use("/api/me/suggestions", suggestionsRouter);
app.use("/api/me/llm-settings", llmSettingsRouter);
app.use("/api/import", importRouter);

const port = env.PORT_API;
app.listen(port, () => {
	process.stdout.write(
		`channel-tidy api listening on http://localhost:${port}\n`,
	);
});
