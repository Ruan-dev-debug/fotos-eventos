import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import { getPrisma } from "./db.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { prismaUserStore, type UserStore } from "./modules/users/user-store.js";

export interface AppOptions {
  jwtSecret: string;
  /** Validade do token (ex.: "7d", "12h"). */
  jwtExpiresIn?: string;
  logger?: boolean;
  /** Troque nos testes para não depender do banco. */
  users?: UserStore;
}

export async function buildApp(opts: AppOptions) {
  const app = Fastify({ logger: opts.logger ?? true });
  await app.register(cors, { origin: true });
  await app.register(jwt, {
    secret: opts.jwtSecret,
    sign: { expiresIn: opts.jwtExpiresIn ?? "7d" },
  });

  app.get("/health", async () => ({ status: "ok" }));

  app.get("/health/db", async (_req, reply) => {
    try {
      await getPrisma().$queryRaw`SELECT 1`;
      return { status: "ok", db: "up" };
    } catch {
      return reply.code(503).send({ status: "error", db: "down" });
    }
  });

  await app.register(authRoutes, { users: opts.users ?? prismaUserStore() });

  return app;
}
