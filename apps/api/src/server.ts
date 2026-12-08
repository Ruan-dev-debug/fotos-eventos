import { config } from "./config.js";
import { buildApp } from "./app.js";
import { createStorage } from "./modules/storage/create-storage.js";

const app = await buildApp({
  jwtSecret: config.JWT_SECRET,
  jwtExpiresIn: config.JWT_EXPIRES_IN,
  storage: createStorage(config),
  watermarkText: config.WATERMARK_TEXT,
  maxUploadBytes: config.MAX_UPLOAD_MB * 1024 * 1024,
});
await app.listen({ port: config.PORT, host: "0.0.0.0" });
