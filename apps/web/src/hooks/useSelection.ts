import { useCallback, useEffect, useMemo, useState } from "react";

const key = (slug: string) => `fotos:selecao:${slug}`;

function load(slug: string): string[] {
  try {
    const raw = sessionStorage.getItem(key(slug));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export interface Selection {
  ids: ReadonlySet<string>;
  count: number;
  has: (id: string) => boolean;
  toggle: (id: string) => void;
  select: (ids: string[]) => void;
  clear: () => void;
}

/**
 * Fotos escolhidas para comprar, por evento. Fica só na aba do navegador (sessionStorage) e guarda
 * apenas ids de fotos, nada da selfie. A Etapa 07 (carrinho) lê esta mesma lista.
 */
export function useSelection(slug: string): Selection {
  const [ids, setIds] = useState<Set<string>>(() => new Set(load(slug)));

  useEffect(() => setIds(new Set(load(slug))), [slug]);

  useEffect(() => {
    try {
      sessionStorage.setItem(key(slug), JSON.stringify([...ids]));
    } catch {
      /* armazenamento indisponível (modo privado): a seleção só dura enquanto a página estiver aberta */
    }
  }, [slug, ids]);

  const toggle = useCallback((id: string) => {
    setIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const select = useCallback((more: string[]) => setIds((prev) => new Set([...prev, ...more])), []);
  const clear = useCallback(() => setIds(new Set()), []);

  return useMemo(
    () => ({ ids, count: ids.size, has: (id: string) => ids.has(id), toggle, select, clear }),
    [ids, toggle, select, clear],
  );
}
