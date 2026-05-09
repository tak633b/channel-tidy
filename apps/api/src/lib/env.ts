import { z } from "zod";

const envSchema = z.object({
	NODE_ENV: z
		.enum(["development", "test", "production"])
		.default("development"),
	PORT_API: z.coerce.number().int().positive().default(3001),
	DATABASE_URL: z.string().default("./data/app.db"),
	OMLX_BASE_URL: z.string().url().default("http://localhost:11437/v1"),
	OMLX_API_KEY: z.string().default("aaaa"),
	OMLX_TRANSLATE_MODEL: z.string().default("Qwen3.6-35B-A3B-4.4bit-msq"),
	SESSION_SECRET: z.string().min(32).optional(),
	TOKEN_ENCRYPTION_KEY: z.string().optional(),
	GOOGLE_CLIENT_ID: z.string().optional(),
	GOOGLE_CLIENT_SECRET: z.string().optional(),
	GOOGLE_REDIRECT_URI: z
		.string()
		.url()
		.default("http://localhost:3001/auth/callback"),
	WEB_BASE_URL: z.string().url().default("http://localhost:5173"),
});

export type Env = z.infer<typeof envSchema>;

export const env: Env = envSchema.parse(process.env);
