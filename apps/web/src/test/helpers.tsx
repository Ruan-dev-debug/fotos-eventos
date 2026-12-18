import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { App } from "../App";
import { ROUTER_FUTURE } from "../router-future";
import type { EventSummary, PhotoSummary } from "../api/client";

export const event = (over: Partial<EventSummary> = {}): EventSummary => ({
  id: "e1",
  name: "Formatura Medicina 2026",
  slug: "formatura-medicina-2026",
  date: "2026-12-20T20:00:00.000Z",
  location: "Centro de Convenções",
  coverUrl: null,
  pricePerPhoto: 1500,
  ...over,
});

export const photos = (n: number, from = 1): PhotoSummary[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${from + i}`,
    previewUrl: `/photos/p${from + i}/preview`,
    createdAt: "2026-12-20T21:00:00.000Z",
  }));

type Handler = (url: URL, init?: RequestInit) => unknown | Response | Promise<unknown | Response>;

/** Troca o fetch: cada rota devolve JSON (ou uma Response pronta). Rotas sem handler dão 404. */
export function mockApi(routes: Record<string, Handler>) {
  const calls: string[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    calls.push(`${init?.method ?? "GET"} ${url.pathname}${url.search}`);
    const handler = routes[`${init?.method ?? "GET"} ${url.pathname}`];
    if (!handler) return new Response(JSON.stringify({ error: "Evento não encontrado" }), { status: 404 });
    const out = await handler(url, init);
    return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200 });
  });
  return { calls, spy };
}

export const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]} future={ROUTER_FUTURE}>
      <App />
    </MemoryRouter>,
  );
