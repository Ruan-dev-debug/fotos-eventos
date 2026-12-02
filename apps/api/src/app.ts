import Fastify from "fastify";
import cors from "@fastify/cors";
import { getPrisma } from "./db.js";

export async function buildApp() {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: true });

  app.get("/health", async () => ({ status: "ok" }));

  app.get("/health/db", async (_req, reply) => {
    try {
      await getPrisma().$queryRaw`SELECT 1`;
      return { status: "ok", db: "up" };
    } catch {
      return reply.code(503).send({ status: "error", db: "down" });
    }
  });

  return app;
}
