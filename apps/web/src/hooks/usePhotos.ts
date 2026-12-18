import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type PhotoSummary } from "../api/client";

export const PHOTOS_PAGE_SIZE = 24;

export interface PhotosState {
  photos: PhotoSummary[];
  total: number;
  /** Primeira carga. */
  loading: boolean;
  /** Carregando mais fotos (botão "Carregar mais"). */
  loadingMore: boolean;
  error: ApiError | null;
  hasMore: boolean;
  loadMore: () => void;
  retry: () => void;
}

/** Fotos de um evento, em páginas. */
export function usePhotos(slug: string): PhotosState {
  const [photos, setPhotos] = useState<PhotoSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0); // última página carregada
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [tick, setTick] = useState(0);
  const wanted = useRef(1); // página que queremos ter carregada

  // Troca de evento (ou "tentar de novo" na primeira carga): recomeça do zero
  useEffect(() => {
    setPhotos([]);
    setTotal(0);
    setPage(0);
    setLoading(true);
    setError(null);
    wanted.current = 1;
    setTick((n) => n + 1);
  }, [slug]);

  useEffect(() => {
    if (tick === 0) return;
    const ctrl = new AbortController();
    const target = wanted.current;
    if (target > 1) setLoadingMore(true);
    api.listPhotos(slug, target, PHOTOS_PAGE_SIZE, ctrl.signal).then(
      (res) => {
        setPhotos((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.photos.filter((p) => !seen.has(p.id))];
        });
        setTotal(res.total);
        setPage(res.page);
        setLoading(false);
        setLoadingMore(false);
      },
      (err: unknown) => {
        if ((err as Error).name === "AbortError") return;
        setError(err instanceof ApiError ? err : new ApiError("Algo deu errado. Tente novamente.", 0));
        setLoading(false);
        setLoadingMore(false);
        wanted.current = page + 1 || 1; // permite repetir a mesma página
      },
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const loadMore = useCallback(() => {
    setError(null);
    wanted.current = page + 1;
    setTick((n) => n + 1);
  }, [page]);

  const retry = useCallback(() => {
    setError(null);
    if (page === 0) setLoading(true);
    wanted.current = page + 1;
    setTick((n) => n + 1);
  }, [page]);

  return { photos, total, loading, loadingMore, error, hasMore: photos.length < total, loadMore, retry };
}
