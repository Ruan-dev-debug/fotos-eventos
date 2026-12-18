/** Endereço da API. Em desenvolvimento: http://localhost:3333 (definido por VITE_API_URL no .env). */
export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:3333").replace(/\/+$/, "");

export interface EventSummary {
  id: string;
  name: string;
  slug: string;
  date: string;
  location: string | null;
  coverUrl: string | null;
  /** Em centavos. */
  pricePerPhoto: number;
}

export interface PhotoSummary {
  id: string;
  /** Caminho relativo da prévia (com marca d'água). Use `assetUrl` para montar o endereço completo. */
  previewUrl: string;
  createdAt: string;
}

export interface PhotoPage {
  photos: PhotoSummary[];
  page: number;
  pageSize: number;
  total: number;
}

export interface SearchMatch {
  photoId: string;
  previewUrl: string;
  /** 0 a 1. Uso interno: não é mostrado ao cliente. */
  similarity: number;
}

export interface SearchResult {
  matches: SearchMatch[];
  /** `complete: false` = ainda há fotos sendo processadas; o resultado pode estar incompleto. */
  indexing: { photos: number; indexed: number; complete: boolean };
}

/** Erro devolvido pela API (ou falha de rede, com status 0). `message` já é legível para o usuário. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export const assetUrl = (path: string) => `${API_URL}${path}`;

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, init);
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError("Não foi possível conectar ao servidor. Verifique sua internet e tente de novo.", 0);
  }

  if (!res.ok) {
    let body: { error?: string; code?: string } = {};
    try {
      body = await res.json();
    } catch {
      /* resposta sem JSON */
    }
    const fallback =
      res.status === 404
        ? "Não encontramos o que você procura."
        : res.status === 429
          ? "Muitas tentativas. Aguarde um minuto e tente de novo."
          : "Algo deu errado. Tente novamente em instantes.";
    throw new ApiError(body.error || fallback, res.status, body.code);
  }
  return (await res.json()) as T;
}

export const api = {
  async listEvents(signal?: AbortSignal): Promise<EventSummary[]> {
    return (await request<{ events: EventSummary[] }>("/events", { signal })).events;
  },
  async getEvent(slug: string, signal?: AbortSignal): Promise<EventSummary> {
    return (await request<{ event: EventSummary }>(`/events/${encodeURIComponent(slug)}`, { signal })).event;
  },
  /** Busca as fotos do evento em que a pessoa da selfie aparece. A selfie não é guardada pelo servidor. */
  searchBySelfie(slug: string, selfie: Blob, signal?: AbortSignal): Promise<SearchResult> {
    const body = new FormData();
    body.append("selfie", selfie, "selfie.jpg");
    return request<SearchResult>(`/events/${encodeURIComponent(slug)}/search-by-selfie`, {
      method: "POST",
      body,
      signal,
    });
  },
  listPhotos(slug: string, page: number, pageSize: number, signal?: AbortSignal): Promise<PhotoPage> {
    return request<PhotoPage>(
      `/events/${encodeURIComponent(slug)}/photos?page=${page}&pageSize=${pageSize}`,
      { signal },
    );
  },
};
