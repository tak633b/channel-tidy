import express, { type Request, type Response } from "express";
import { env } from "./lib/env";

const app = express();
app.use(express.json());

app.get("/healthz", (_req: Request, res: Response) => {
	res.json({ ok: true, service: "channel-tidy-api", version: "0.1.0" });
});

const port = env.PORT_API;
app.listen(port, () => {
	process.stdout.write(
		`channel-tidy api listening on http://localhost:${port}\n`,
	);
});
