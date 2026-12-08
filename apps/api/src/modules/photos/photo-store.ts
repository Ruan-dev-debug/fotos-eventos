import type { PhotoStatus } from "@prisma/client";
import { getPrisma } from "../../db.js";

export interface PhotoRecord {
  id: string;
  eventId: string;
  /** Null quando quem enviou foi um administrador. */
  photographerId: string | null;
  /** Chave do arquivo original (área privada). Nunca expor ao público. */
  originalKey: string;
  previewKey: string | null;
  status: PhotoStatus;
  uploadedById: string;
  createdAt: Date;
}

export interface NewPhoto {
  id: string;
  eventId: string;
  photographerId: string | null;
  originalKey: string;
  previewKey: string;
  status: PhotoStatus;
  uploadedById: string;
}

export interface PhotoStore {
  create(data: NewPhoto): Promise<PhotoRecord>;
  findById(id: string): Promise<PhotoRecord | null>;
  listByEvent(
    eventId: string,
    opts: { onlyReady: boolean; page: number; pageSize: number },
  ): Promise<{ photos: PhotoRecord[]; total: number }>;
  /** A foto já foi vendida? (fotos vendidas não podem ser apagadas) */
  hasSales(id: string): Promise<boolean>;
  delete(id: string): Promise<void>;
}

const select = {
  id: true,
  eventId: true,
  photographerId: true,
  originalKey: true,
  previewKey: true,
  status: true,
  uploadedById: true,
  createdAt: true,
} as const;

export function prismaPhotoStore(): PhotoStore {
  const db = () => getPrisma();

  return {
    create: (data) => db().photo.create({ data, select }),

    findById: (id) => db().photo.findUnique({ where: { id }, select }),

    async listByEvent(eventId, { onlyReady, page, pageSize }) {
      const where = { eventId, ...(onlyReady ? { status: "READY" as const } : {}) };
      const [photos, total] = await Promise.all([
        db().photo.findMany({
          where,
          select,
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db().photo.count({ where }),
      ]);
      return { photos, total };
    },

    async hasSales(id) {
      return (await db().orderItem.count({ where: { photoId: id } })) > 0;
    },

    async delete(id) {
      await db().photo.delete({ where: { id } });
    },
  };
}
