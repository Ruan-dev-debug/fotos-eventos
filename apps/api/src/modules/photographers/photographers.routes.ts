import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/guards.js";
import { hashPassword } from "../auth/password.js";
import { EmailAlreadyUsedError } from "../users/user-store.js";
import type { PhotographerRecord, PhotographerStore } from "./photographer-store.js";
import "../auth/jwt-types.js";

const createBody = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  // Senha inicial, definida pelo administrador. bcrypt só considera 72 caracteres.
  password: z.string().min(8, "Mínimo de 8 caracteres").max(72),
  pixKey: z.string().trim().min(1).max(140).nullish(),
});

const publicPhotographer = (p: PhotographerRecord) => ({
  id: p.id,
  name: p.name,
  email: p.email,
  pixKey: p.pixKey,
});

export async function photographerRoutes(app: FastifyInstance, opts: { photographers: PhotographerStore }) {
  const { photographers } = opts;
  const admin = { preHandler: requireRole("ADMIN") };

  app.get("/admin/photographers", admin, async () => ({
    photographers: (await photographers.list()).map(publicPhotographer),
  }));

  // Fotógrafos não se cadastram sozinhos: o administrador cria a conta.
  app.post("/admin/photographers", admin, async (req, reply) => {
    const parsed = createBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Dados inválidos", details: parsed.error.flatten().fieldErrors });
    }
    const { password, ...rest } = parsed.data;

    try {
      const created = await photographers.create({ ...rest, passwordHash: await hashPassword(password) });
      return reply.code(201).send({ photographer: publicPhotographer(created) });
    } catch (err) {
      if (err instanceof EmailAlreadyUsedError) {
        return reply.code(409).send({ error: "E-mail já cadastrado" });
      }
      throw err;
    }
  });
}
