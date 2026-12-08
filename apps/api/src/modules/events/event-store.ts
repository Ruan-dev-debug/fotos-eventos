import { getPrisma } from "../../db.js";

export interface EventRecord {
  id: string;
  name: string;
  slug: string;
  date: Date;
  location: string | null;
  coverUrl: string | null;
  /** Em centavos. */
  pricePerPhoto: number;
  published: boolean;
  createdAt: Date;
}

export interface NewEvent {
  name: string;
  slug: string;
  date: Date;
  location?: string | null;
  coverUrl?: string | null;
  pricePerPhoto: number;
  published?: boolean;
}

export type EventPatch = Partial<Omit<NewEvent, "slug">>;

export interface PhotographerSummary {
  id: string;
  name: string;
  email: string;
}

/**
 * Acesso a eventos e ao vínculo evento↔fotógrafo.
 * As rotas dependem desta interface (e não do Prisma) para poderem ser testadas sem banco.
 */
export interface EventStore {
  list(opts: { onlyPublished: boolean }): Promise<EventRecord[]>;
  findById(id: string): Promise<EventRecord | null>;
  findBySlug(slug: string): Promise<EventRecord | null>;
  slugExists(slug: string): Promise<boolean>;
  create(data: NewEvent): Promise<EventRecord>;
  update(id: string, patch: EventPatch): Promise<EventRecord | null>;

  /** Vincula (idempotente). */
  addPhotographer(eventId: string, photographerId: string): Promise<void>;
  /** Desvincula; devolve false se não havia vínculo. */
  removePhotographer(eventId: string, photographerId: string): Promise<boolean>;
  listPhotographers(eventId: string): Promise<PhotographerSummary[]>;
  /** Eventos em que o usuário (fotógrafo) está vinculado. */
  listByPhotographerUser(userId: string): Promise<EventRecord[]>;
  /** O usuário (fotógrafo) está vinculado a este evento? */
  isUserLinked(eventId: string, userId: string): Promise<boolean>;
}

const eventSelect = {
  id: true,
  name: true,
  slug: true,
  date: true,
  location: true,
  coverUrl: true,
  pricePerPhoto: true,
  published: true,
  createdAt: true,
} as const;

export function prismaEventStore(): EventStore {
  const db = () => getPrisma();

  return {
    list: ({ onlyPublished }) =>
      db().event.findMany({
        where: onlyPublished ? { published: true } : undefined,
        orderBy: { date: "desc" },
        select: eventSelect,
      }),

    findById: (id) => db().event.findUnique({ where: { id }, select: eventSelect }),
    findBySlug: (slug) => db().event.findUnique({ where: { slug }, select: eventSelect }),
    slugExists: async (slug) => (await db().event.count({ where: { slug } })) > 0,
    create: (data) => db().event.create({ data, select: eventSelect }),

    async update(id, patch) {
      const exists = await db().event.count({ where: { id } });
      if (!exists) return null;
      return db().event.update({ where: { id }, data: patch, select: eventSelect });
    },

    async addPhotographer(eventId, photographerId) {
      await db().eventPhotographer.upsert({
        where: { eventId_photographerId: { eventId, photographerId } },
        create: { eventId, photographerId },
        update: {},
      });
    },

    async removePhotographer(eventId, photographerId) {
      const { count } = await db().eventPhotographer.deleteMany({ where: { eventId, photographerId } });
      return count > 0;
    },

    async listPhotographers(eventId) {
      const rows = await db().eventPhotographer.findMany({
        where: { eventId },
        select: { photographer: { select: { id: true, user: { select: { name: true, email: true } } } } },
      });
      return rows.map((r) => ({
        id: r.photographer.id,
        name: r.photographer.user.name,
        email: r.photographer.user.email,
      }));
    },

    async isUserLinked(eventId, userId) {
      const count = await db().eventPhotographer.count({ where: { eventId, photographer: { userId } } });
      return count > 0;
    },

    async listByPhotographerUser(userId) {
      const rows = await db().eventPhotographer.findMany({
        where: { photographer: { userId } },
        select: { event: { select: eventSelect } },
      });
      return rows.map((r) => r.event).sort((a, b) => b.date.getTime() - a.date.getTime());
    },
  };
}
