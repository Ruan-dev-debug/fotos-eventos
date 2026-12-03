import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { EmailAlreadyUsedError, type UserRecord, type UserStore } from "../users/user-store.js";
import { authenticate } from "./guards.js";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password.js";
import "./jwt-types.js";

const email = z.string().trim().toLowerCase().email().max(254);
// bcrypt só considera os primeiros 72 caracteres
const password = z.string().min(8, "Mínimo de 8 caracteres").max(72);

const registerBody = z.object({
  name: z.string().trim().min(2).max(100),
  email,
  password,
});

const loginBody = z.object({ email, password: z.string().min(1).max(72) });

function publicUser(u: UserRecord) {
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

export async function authRoutes(app: FastifyInstance, opts: { users: UserStore }) {
  const { users } = opts;

  const issueToken = (u: UserRecord) => app.jwt.sign({ sub: u.id, role: u.role });

  // Cadastro público: sempre cria CLIENTE. Admin e fotógrafo são criados por um admin.
  app.post("/auth/register", async (req, reply) => {
    const parsed = registerBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Dados inválidos", details: parsed.error.flatten().fieldErrors });
    }
    const { name, email, password } = parsed.data;

    if (await users.findByEmail(email)) {
      return reply.code(409).send({ error: "E-mail já cadastrado" });
    }

    try {
      const user = await users.create({
        name,
        email,
        passwordHash: await hashPassword(password),
        role: "CUSTOMER",
      });
      return reply.code(201).send({ user: publicUser(user), token: issueToken(user) });
    } catch (err) {
      if (err instanceof EmailAlreadyUsedError) {
        return reply.code(409).send({ error: "E-mail já cadastrado" });
      }
      throw err;
    }
  });

  app.post("/auth/login", async (req, reply) => {
    const parsed = loginBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Dados inválidos" });
    }
    const { email, password } = parsed.data;

    const user = await users.findByEmail(email);
    // Compara sempre, mesmo sem usuário, para não revelar por tempo de resposta se o e-mail existe.
    const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      return reply.code(401).send({ error: "E-mail ou senha incorretos" });
    }
    return { user: publicUser(user), token: issueToken(user) };
  });

  app.get("/auth/me", { preHandler: authenticate }, async (req, reply) => {
    const user = await users.findById(req.user.sub);
    if (!user) return reply.code(401).send({ error: "Não autenticado" });
    return { user: publicUser(user) };
  });
}
