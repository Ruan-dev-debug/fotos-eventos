import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { uniqueSlug } from "../../lib/slug.js";
import { requireRole } from "../auth/guards.js";
import type { PhotographerStore } from "../photographers/photographer-store.js";
import type { EventRecord, EventStore } from "./event-store.js";
import "../auth/jwt-types.js";

const eventFields = {
  name: z.string().trim().min(3).max(120),
  date: z.coerce.date(),
  location: z.string().trim().max(200).nullish(),
  coverUrl: z.string().url().max(500).nullish(),
  /** Em centavos (ex.: R$ 15,00 = 1500). */
  pricePerPhoto: z.number().int().min(1).max(1_000_000),
  published: z.boolean().optional(),
};

const createBody = z.object(eventFields);
const patchBody = z
  .object(eventFields)
  .partial()
  .refine((o) => Object.keys(o).length > 0, "Envie ao menos um campo");

const idParams = z.object({ id: z.string().min(1) });
const linkParams = z.object({ id: z.string().min(1), photographerId: z.string().min(1) });
const slugParams = z.object({ slug: z.string().min(1) });

/** O que o público (clientes) pode ver de um evento. */
function publicEvent(e: EventRecord) {
  return {
    id: e.id,
    name: e.name,
    slug: e.slug,
    date: e.date,
    location: e.location,
    coverUrl: e.coverUrl,
    pricePerPhoto: e.pricePerPhoto,
  };
}

const invalid = (reply: FastifyReply, error: z.ZodError) =>
  reply.code(400).send({ error: "Dados inválidos", details: error.flatten().fieldErrors });

export async function eventRoutes(
  app: FastifyInstance,
  opts: { events: EventStore; photographers: PhotographerStore },
) {
  const { events, photographers } = opts;
  const admin = { preHandler: requireRole("ADMIN") };

  // ---------- Público: só eventos publicados ----------

  app.get("/events", async () => {
    const list = await events.list({ onlyPublished: true });
    return { events: list.map(publicEvent) };
  });

  app.get("/events/:slug", async (req, reply) => {
    const { slug } = slugParams.parse(req.params);
    const event = await events.findBySlug(slug);
    if (!event || !event.published) return reply.code(404).send({ error: "Evento não encontrado" });
    return { event: publicEvent(event) };
  });

  // ---------- Administrador ----------

  app.get("/admin/events", admin, async () => ({ events: await events.list({ onlyPublished: false }) }));

  app.post("/admin/events", admin, async (req, reply) => {
    const parsed = createBody.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);

    // O slug nasce do nome e não muda depois (links compartilhados continuam valendo).
    const slug = await uniqueSlug(parsed.data.name, (s) => events.slugExists(s));
    const event = await events.create({ ...parsed.data, slug, published: parsed.data.published ?? false });
    return reply.code(201).send({ event });
  });

  app.get("/admin/events/:id", admin, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const event = await events.findById(id);
    if (!event) return reply.code(404).send({ error: "Evento não encontrado" });
    return { event, photographers: await events.listPhotographers(id) };
  });

  app.patch("/admin/events/:id", admin, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const parsed = patchBody.safeParse(req.body);
    if (!parsed.success) return invalid(reply, parsed.error);

    const event = await events.update(id, parsed.data);
    if (!event) return reply.code(404).send({ error: "Evento não encontrado" });
    return { event };
  });

  app.put("/admin/events/:id/photographers/:photographerId", admin, async (req, reply) => {
    const { id, photographerId } = linkParams.parse(req.params);
    if (!(await events.findById(id))) return reply.code(404).send({ error: "Evento não encontrado" });
    if (!(await photographers.findById(photographerId))) {
      return reply.code(404).send({ error: "Fotógrafo não encontrado" });
    }
    await events.addPhotographer(id, photographerId);
    return reply.code(204).send();
  });

  app.delete("/admin/events/:id/photographers/:photographerId", admin, async (req, reply) => {
    const { id, photographerId } = linkParams.parse(req.params);
    const removed = await events.removePhotographer(id, photographerId);
    if (!removed) return reply.code(404).send({ error: "Vínculo não encontrado" });
    return reply.code(204).send();
  });

  // ---------- Fotógrafo: só os eventos em que está vinculado ----------

  app.get("/photographer/events", { preHandler: requireRole("PHOTOGRAPHER") }, async (req) => ({
    events: await events.listByPhotographerUser(req.user.sub),
  }));
}
