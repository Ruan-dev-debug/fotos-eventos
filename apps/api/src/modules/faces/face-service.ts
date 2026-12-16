import { z } from "zod";
import { EMBEDDING_DIM, type FaceInput } from "./face-store.js";

/** Falha ao falar com o serviço de IA. `retryable` = vale tentar de novo mais tarde. */
export class FaceServiceError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Cliente do serviço de IA (apps/ai). Em testes, troque por um falso. */
export interface FaceService {
  /** Rostos encontrados na foto (lista vazia = foto sem rostos). */
  detect(image: Buffer): Promise<FaceInput[]>;
  /** Embedding do único rosto da selfie. Lança FaceServiceError com `code` (no_face, multiple_faces...) se não servir. */
  embedSelfie(image: Buffer): Promise<number[]>;
}

const boxSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  score: z.number(),
});
const faceSchema = z.object({ box: boxSchema, embedding: z.array(z.number()).length(EMBEDDING_DIM) });
const detectSchema = z.object({ faces: z.array(faceSchema) });
const selfieSchema = z.object({ face: faceSchema });

export interface HttpFaceServiceOptions {
  baseUrl: string;
  token: string;
  /** Tempo máximo de cada chamada. */
  timeoutMs?: number;
  /** Troque nos testes. */
  fetchImpl?: typeof fetch;
}

export function createHttpFaceService(opts: HttpFaceServiceOptions): FaceService {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const doFetch = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 30_000;

  async function post<T>(path: string, image: Buffer, schema: z.ZodType<T>): Promise<T> {
    const form = new FormData();
    form.append("image", new Blob([new Uint8Array(image)], { type: "image/jpeg" }), "image.jpg");

    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method: "POST",
        headers: { "x-ai-token": opts.token },
        body: form,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      // rede fora do ar, timeout, serviço reiniciando...
      throw new FaceServiceError(`Serviço de IA indisponível: ${(err as Error).message}`, true);
    }

    if (!res.ok) {
      let code: string | undefined;
      try {
        code = ((await res.json()) as { error?: string }).error;
      } catch {
        /* corpo não é JSON */
      }
      // 4xx (exceto 429) é problema da imagem/configuração: repetir não adianta.
      const retryable = res.status >= 500 || res.status === 429;
      throw new FaceServiceError(`Serviço de IA respondeu ${res.status}${code ? ` (${code})` : ""}`, retryable, code);
    }

    const parsed = schema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new FaceServiceError("Resposta inesperada do serviço de IA", false);
    return parsed.data;
  }

  return {
    async detect(image) {
      const { faces } = await post("/v1/faces/detect", image, detectSchema);
      return faces;
    },
    async embedSelfie(image) {
      const { face } = await post("/v1/faces/embed-selfie", image, selfieSchema);
      return face.embedding;
    },
  };
}
