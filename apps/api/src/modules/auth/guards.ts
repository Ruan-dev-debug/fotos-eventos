import type { Role } from "@prisma/client";
import type { FastifyReply, FastifyRequest } from "fastify";
import "./jwt-types.js";

/** Exige um token JWT válido. Use em `preHandler`. */
export async function authenticate(req: FastifyRequest, reply: FastifyReply) {
  try {
    await req.jwtVerify();
  } catch {
    return reply.code(401).send({ error: "Não autenticado" });
  }
}

/** Exige token válido E um dos papéis informados. Use em `preHandler`. */
export function requireRole(...roles: Role[]) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    await authenticate(req, reply);
    if (reply.sent) return;
    if (!roles.includes(req.user.role)) {
      return reply.code(403).send({ error: "Sem permissão" });
    }
  };
}
