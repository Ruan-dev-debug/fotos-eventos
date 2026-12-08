import { config as loadEnv } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

// O .env fica na raiz do monorepo (3 pastas acima de src/)
const rootDir = fileURLToPath(new URL("../../../", import.meta.url));
loadEnv({ path: path.join(rootDir, ".env") });
import { z } from "zod";

const schema = z
  .object({
    PORT: z.coerce.number().default(3333),
    DATABASE_URL: z.string().min(1),
    JWT_SECRET: z.string().min(16, "JWT_SECRET precisa ter ao menos 16 caracteres"),
    JWT_EXPIRES_IN: z.string().default("7d"),
    PLATFORM_COMMISSION_RATE: z.coerce.number().min(0).max(1).default(0.2),

    // Armazenamento de fotos: "local" (disco, desenvolvimento) ou "s3" (produção)
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    STORAGE_LOCAL_DIR: z.string().default("storage"),
    S3_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().default("us-east-1"),
    S3_ACCESS_KEY: z.string().optional(),
    S3_SECRET_KEY: z.string().optional(),
    S3_BUCKET_ORIGINALS: z.string().optional(),
    S3_BUCKET_PREVIEWS: z.string().optional(),

    // Upload e prévia
    WATERMARK_TEXT: z.string().min(1).max(40).default("PREVIEW"),
    MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(100).default(25),
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_DRIVER !== "s3") return;
    for (const key of ["S3_ACCESS_KEY", "S3_SECRET_KEY", "S3_BUCKET_ORIGINALS", "S3_BUCKET_PREVIEWS"] as const) {
      if (!env[key]) {
        ctx.addIssue({ code: "custom", path: [key], message: `${key} é obrigatório quando STORAGE_DRIVER=s3` });
      }
    }
  });

const parsed = schema.parse(process.env);

export const config = {
  ...parsed,
  /** Pasta do armazenamento local, sempre relativa à raiz do projeto. */
  STORAGE_LOCAL_DIR: path.resolve(rootDir, parsed.STORAGE_LOCAL_DIR),
};
