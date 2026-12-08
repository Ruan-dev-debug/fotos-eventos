import type { EventRecord, EventStore } from "../modules/events/event-store.js";
import type { PhotographerRecord, PhotographerStore } from "../modules/photographers/photographer-store.js";
import type { PhotoRecord, PhotoStore } from "../modules/photos/photo-store.js";
import { EmailAlreadyUsedError, type UserRecord, type UserStore } from "../modules/users/user-store.js";

// Armazenamentos em memória, só para testes (sem banco de dados).

export function memoryUsers(): UserStore & { all: UserRecord[] } {
  const all: UserRecord[] = [];
  return {
    all,
    async findByEmail(email) {
      return all.find((u) => u.email === email) ?? null;
    },
    async findById(id) {
      return all.find((u) => u.id === id) ?? null;
    },
    async create(data) {
      const user = { id: `u${all.length + 1}`, ...data };
      all.push(user);
      return user;
    },
  };
}

export function memoryPhotographers(users: ReturnType<typeof memoryUsers>): PhotographerStore {
  const all: PhotographerRecord[] = [];
  return {
    async create({ name, email, passwordHash, pixKey }) {
      if (users.all.some((u) => u.email === email)) throw new EmailAlreadyUsedError();
      const user = await users.create({ name, email, passwordHash, role: "PHOTOGRAPHER" });
      const record = { id: `p${all.length + 1}`, userId: user.id, name, email, pixKey: pixKey ?? null };
      all.push(record);
      return record;
    },
    async list() {
      return [...all];
    },
    async findById(id) {
      return all.find((p) => p.id === id) ?? null;
    },
    async findByUserId(userId) {
      return all.find((p) => p.userId === userId) ?? null;
    },
  };
}

export function memoryEvents(photographers: PhotographerStore): EventStore {
  const events: EventRecord[] = [];
  const links = new Set<string>(); // "eventId|photographerId"
  const key = (e: string, p: string) => `${e}|${p}`;

  return {
    async list({ onlyPublished }) {
      return events.filter((e) => !onlyPublished || e.published);
    },
    async findById(id) {
      return events.find((e) => e.id === id) ?? null;
    },
    async findBySlug(slug) {
      return events.find((e) => e.slug === slug) ?? null;
    },
    async slugExists(slug) {
      return events.some((e) => e.slug === slug);
    },
    async create(data) {
      const event: EventRecord = {
        id: `e${events.length + 1}`,
        location: null,
        coverUrl: null,
        published: false,
        createdAt: new Date(),
        ...data,
      };
      events.push(event);
      return event;
    },
    async update(id, patch) {
      const event = events.find((e) => e.id === id);
      if (!event) return null;
      Object.assign(event, patch);
      return event;
    },
    async addPhotographer(eventId, photographerId) {
      links.add(key(eventId, photographerId));
    },
    async removePhotographer(eventId, photographerId) {
      return links.delete(key(eventId, photographerId));
    },
    async listPhotographers(eventId) {
      const out = [];
      for (const k of links) {
        const [e, p] = k.split("|");
        const photographer = e === eventId ? await photographers.findById(p) : null;
        if (photographer) out.push({ id: photographer.id, name: photographer.name, email: photographer.email });
      }
      return out;
    },
    async isUserLinked(eventId, userId) {
      const mine = (await photographers.list()).find((p) => p.userId === userId);
      return Boolean(mine && links.has(key(eventId, mine.id)));
    },
    async listByPhotographerUser(userId) {
      const mine = (await photographers.list()).find((p) => p.userId === userId);
      if (!mine) return [];
      return events.filter((e) => links.has(key(e.id, mine.id)));
    },
  };
}


export function memoryPhotos(sales: Set<string> = new Set()): PhotoStore & { all: PhotoRecord[] } {
  const all: PhotoRecord[] = [];
  return {
    all,
    async create(data) {
      const record: PhotoRecord = { ...data, createdAt: new Date(Date.now() + all.length) };
      all.push(record);
      return record;
    },
    async findById(id) {
      return all.find((p) => p.id === id) ?? null;
    },
    async listByEvent(eventId, { onlyReady, page, pageSize }) {
      const rows = all.filter((p) => p.eventId === eventId && (!onlyReady || p.status === "READY"));
      return { photos: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length };
    },
    async hasSales(id) {
      return sales.has(id);
    },
    async delete(id) {
      const i = all.findIndex((p) => p.id === id);
      if (i >= 0) all.splice(i, 1);
    },
  };
}
