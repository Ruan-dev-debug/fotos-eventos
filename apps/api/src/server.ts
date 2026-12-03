import { config } from "./config.js";
import { buildApp } from "./app.js";

const app = await buildApp({
  jwtSecret: config.JWT_SECRET,
  jwtExpiresIn: config.JWT_EXPIRES_IN,
});
await app.listen({ port: config.PORT, host: "0.0.0.0" });
