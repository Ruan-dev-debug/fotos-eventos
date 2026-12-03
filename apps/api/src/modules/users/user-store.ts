import type { Role } from "@prisma/client";
import { getPrisma } from "../../db.js";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
}

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
}

/** Erro lançado quando o e-mail já existe. */
export class EmailAlreadyUsedError extends Error {
  constructor() {
    super("E-mail já cadastrado");
  }
}

/**
 * Acesso aos usuários. As rotas dependem desta interface (e não do Prisma),
 * o que permite testar sem banco de dados.
 */
export interface UserStore {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(data: NewUser): Promise<UserRecord>;
}

export function prismaUserStore(): UserStore {
  const select = { id: true, name: true, email: true, passwordHash: true, role: true } as const;

  return {
    findByEmail: (email) => getPrisma().user.findUnique({ where: { email }, select }),
    findById: (id) => getPrisma().user.findUnique({ where: { id }, select }),
    async create(data) {
      try {
        return await getPrisma().user.create({ data, select });
      } catch (err) {
        // P2002 = violação de unicidade (e-mail duplicado)
        if (typeof err === "object" && err && (err as { code?: string }).code === "P2002") {
          throw new EmailAlreadyUsedError();
        }
        throw err;
      }
    },
  };
}
