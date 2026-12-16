import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/guards.js";
import type { EventStore } from "../events/event-store.js";
import type { FaceStore } from "./face-store.js";
import type { PhotoIndexer } from "./photo-indexer.js";
import "../auth/jwt-types.js";

const idParams = z.object({ id: z.string().min(1) });

export interface FaceRoutesOptions {
  faces: FaceStore;
  events: EventStore;
  /** Ausente quando o serviço de IA não está configurado. */
  indexer?: PhotoIndexer;
}

export async function faceRoutes(app: FastifyInstance, opts: FaceRoutesOptions) {
  const { faces, events, indexer } = opts;
  const staff = { preHandler: requireRole("ADMIN", "PHOTOGRAPHER") };

  const canManage = async (user: { sub: string; role: string }, eventId: string) =>
    user.role === "ADMIN" || (user.role === "PHOTOGRAPHER" && (await events.isUserLinked(eventId, user.sub)));

  /** Valida evento + permissão. Devolve true se a resposta de erro já foi enviada. */
  async function deny(req: { user: { sub: string; role: string } }, reply: import("fastify").FastifyReply, eventId: string) {
    if (!(await events.findById(eventId))) {
      await reply.code(404).send({ error: "Evento não encontrado" });
      return true;
    }
    if (!(await canManage(req.user, eventId))) {
      await reply.code(403).send({ error: "Você não está vinculado a este evento" });
      return true;
    }
    return false;
  }

  // Quantas fotos do evento já foram lidas pela IA
  app.get("/manage/events/:id/faces", staff, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    if (await deny(req, reply, id)) return;
    const stats = await faces.stats(id);
    return { ...stats, aiEnabled: Boolean(indexer), queued: indexer?.pending() ?? 0 };
  });

  // Manda para a IA as fotos que ainda não foram lidas (ex.: a IA estava fora do ar no upload)
  app.post("/manage/events/:id/faces/reindex", staff, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    if (await deny(req, reply, id)) return;
    if (!indexer) return reply.code(503).send({ error: "Serviço de IA não configurado" });
    const queued = await indexer.reindex({ eventId: id });
    return reply.code(202).send({ queued });
  });
}
