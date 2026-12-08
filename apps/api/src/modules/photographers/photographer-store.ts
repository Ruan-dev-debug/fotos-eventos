import { getPrisma } from "../../db.js";
import { EmailAlreadyUsedError } from "../users/user-store.js";

export interface PhotographerRecord {
  id: string;
  userId: string;
  name: string;
  email: string;
  pixKey: string | null;
}

export interface NewPhotographer {
  name: string;
  email: string;
  passwordHash: string;
  pixKey?: string | null;
}

export interface PhotographerStore {
  /** Cria o usuário (papel PHOTOGRAPHER) e o perfil de fotógrafo juntos. */
  create(data: NewPhotographer): Promise<PhotographerRecord>;
  list(): Promise<PhotographerRecord[]>;
  findById(id: string): Promise<PhotographerRecord | null>;
  /** Perfil de fotógrafo a partir do usuário logado. */
  findByUserId(userId: string): Promise<PhotographerRecord | null>;
}

const select = {
  id: true,
  userId: true,
  pixKey: true,
  user: { select: { name: true, email: true } },
} as const;

type Row = {
  id: string;
  userId: string;
  pixKey: string | null;
  user: { name: string; email: string };
};

const toRecord = (r: Row): PhotographerRecord => ({
  id: r.id,
  userId: r.userId,
  name: r.user.name,
  email: r.user.email,
  pixKey: r.pixKey,
});

export function prismaPhotographerStore(): PhotographerStore {
  const db = () => getPrisma();

  return {
    async create({ name, email, passwordHash, pixKey }) {
      try {
        // Uma transação: ou cria usuário + perfil, ou nenhum dos dois.
        const row = await db().photographer.create({
          data: {
            pixKey: pixKey ?? null,
            user: { create: { name, email, passwordHash, role: "PHOTOGRAPHER" } },
          },
          select,
        });
        return toRecord(row);
      } catch (err) {
        if (typeof err === "object" && err && (err as { code?: string }).code === "P2002") {
          throw new EmailAlreadyUsedError();
        }
        throw err;
      }
    },

    async list() {
      const rows = await db().photographer.findMany({ select, orderBy: { user: { name: "asc" } } });
      return rows.map(toRecord);
    },

    async findById(id) {
      const row = await db().photographer.findUnique({ where: { id }, select });
      return row ? toRecord(row) : null;
    },

    async findByUserId(userId) {
      const row = await db().photographer.findUnique({ where: { userId }, select });
      return row ? toRecord(row) : null;
    },
  };
}
