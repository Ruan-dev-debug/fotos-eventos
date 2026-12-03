import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";

// O .env fica na raiz do monorepo (3 pastas acima de src/)
loadEnv({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().default(3333),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16, "JWT_SECRET precisa ter ao menos 16 caracteres"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  PLATFORM_COMMISSION_RATE: z.coerce.number().min(0).max(1).default(0.2),
});

export const config = schema.parse(process.env);
