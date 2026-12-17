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

    // Serviço de IA (opcional: sem URL, o upload funciona mas as fotos não são indexadas)
    AI_SERVICE_URL: z.string().url().optional(),
    AI_SERVICE_TOKEN: z.string().optional(),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300_000).default(30_000),
    // Busca por selfie: similaridade mínima (0 a 1; maior = mais rígido), máximo de fotos, limites
    FACE_MATCH_MIN_SIMILARITY: z.coerce.number().min(0.1).max(0.95).default(0.4),
    FACE_SEARCH_LIMIT: z.coerce.number().int().min(1).max(500).default(100),
    SELFIE_MAX_MB: z.coerce.number().int().min(1).max(25).default(10),
    SELFIE_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(600).default(10),
    FACE_INDEX_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(2),
  })
  .superRefine((env, ctx) => {
    if (env.AI_SERVICE_URL && (env.AI_SERVICE_TOKEN ?? "").length < 16) {
      ctx.addIssue({ code: "custom", path: ["AI_SERVICE_TOKEN"], message: "AI_SERVICE_TOKEN (mínimo 16 caracteres) é obrigatório quando AI_SERVICE_URL está definido" });
    }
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
