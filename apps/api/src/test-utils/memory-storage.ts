import { Readable } from "node:stream";
import type { FileStorage, StorageArea } from "../modules/storage/file-storage.js";

/** Armazenamento em memória, só para testes. */
export function memoryStorage(): FileStorage & { files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>();
  const id = (area: StorageArea, key: string) => `${area}/${key}`;

  return {
    files,
    async put(area, key, data) {
      files.set(id(area, key), data);
    },
    async get(area, key) {
      const data = files.get(id(area, key));
      if (!data) return null;
      return { stream: Readable.from(data), size: data.length, contentType: "image/jpeg" };
    },
    async delete(area, key) {
      files.delete(id(area, key));
    },
  };
}
