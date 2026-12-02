import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().default(3333),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(1),
  PLATFORM_COMMISSION_RATE: z.coerce.number().min(0).max(1).default(0.2),
});

export const config = schema.parse(process.env);
