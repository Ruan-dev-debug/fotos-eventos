import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { event, mockApi, photos, renderAt } from "../test/helpers";

const slug = "formatura-medicina-2026";

describe("página do evento", () => {
  it("mostra dados do evento e a galeria só com prévias (marca d'água)", async () => {
    mockApi({
      [`GET /events/${slug}`]: () => ({ event: event() }),
      [`GET /events/${slug}/photos`]: () => ({ photos: photos(3), page: 1, pageSize: 24, total: 3 }),
    });
    renderAt(`/eventos/${slug}`);
    expect(await screen.findByRole("heading", { name: "Formatura Medicina 2026", level: 1 })).toBeInTheDocument();
    const imgs = await screen.findAllByRole("img");
    expect(imgs).toHaveLength(3);
    for (const img of imgs) expect(img.getAttribute("src")).toMatch(/\/photos\/p\d+\/preview$/);
    expect(screen.getByRole("heading", { name: /Fotos do evento/ })).toHaveTextContent("3");
    expect(screen.queryByRole("button", { name: /Carregar mais/ })).not.toBeInTheDocument();
  });

  it("paginação: carrega mais fotos sem repetir as que já estão na tela", async () => {
    const m = mockApi({
      [`GET /events/${slug}`]: () => ({ event: event() }),
      [`GET /events/${slug}/photos`]: (url) =>
        url.searchParams.get("page") === "1"
          ? { photos: photos(24), page: 1, pageSize: 24, total: 26 }
          : { photos: [...photos(1, 24), ...photos(2, 25)], page: 2, pageSize: 24, total: 26 },
    });
    renderAt(`/eventos/${slug}`);
    const more = await screen.findByRole("button", { name: /Carregar mais fotos \(24 de 26\)/ });
    await userEvent.click(more);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(26)); // p24 repetida não duplica
    expect(screen.queryByRole("button", { name: /Carregar mais/ })).not.toBeInTheDocument();
    expect(m.calls.filter((c) => c.includes("/photos?"))).toEqual([
      `GET /events/${slug}/photos?page=1&pageSize=24`,
      `GET /events/${slug}/photos?page=2&pageSize=24`,
    ]);
  });

  it("falha ao carregar mais: mantém as fotos e oferece tentar de novo", async () => {
    let failSecond = true;
    mockApi({
      [`GET /events/${slug}`]: () => ({ event: event() }),
      [`GET /events/${slug}/photos`]: (url) => {
        if (url.searchParams.get("page") === "1") return { photos: photos(24), page: 1, pageSize: 24, total: 30 };
        return failSecond
          ? new Response(JSON.stringify({ error: "Falha temporária" }), { status: 500 })
          : { photos: photos(6, 25), page: 2, pageSize: 24, total: 30 };
      },
    });
    renderAt(`/eventos/${slug}`);
    await userEvent.click(await screen.findByRole("button", { name: /Carregar mais/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha temporária");
    expect(screen.getAllByRole("img")).toHaveLength(24);
    failSecond = false;
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(30));
  });

  it("evento sem fotos", async () => {
    mockApi({
      [`GET /events/${slug}`]: () => ({ event: event() }),
      [`GET /events/${slug}/photos`]: () => ({ photos: [], page: 1, pageSize: 24, total: 0 }),
    });
    renderAt(`/eventos/${slug}`);
    expect(await screen.findByText("Ainda não há fotos neste evento")).toBeInTheDocument();
  });

  it("evento inexistente ou não publicado: 404 amigável com link de volta", async () => {
    mockApi({});
    renderAt("/eventos/nao-existe");
    expect(await screen.findByText("Evento não encontrado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver todos os eventos" })).toHaveAttribute("href", "/");
  });

  it("foto ampliada: abre, navega com as setas, fecha com Esc e devolve o foco", async () => {
    mockApi({
      [`GET /events/${slug}`]: () => ({ event: event() }),
      [`GET /events/${slug}/photos`]: () => ({ photos: photos(3), page: 1, pageSize: 24, total: 3 }),
    });
    renderAt(`/eventos/${slug}`);
    const tile = await screen.findByRole("button", { name: "Ver foto 2 ampliada" });
    await userEvent.click(tile);

    const dialog = screen.getByRole("dialog", { name: "Foto 2 de 3" });
    expect(within(dialog).getByAltText("Foto 2")).toHaveAttribute("src", expect.stringContaining("/photos/p2/preview"));
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("dialog", { name: "Foto 3 de 3" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Próxima foto" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Foto anterior" }));
    expect(screen.getByRole("dialog", { name: "Foto 2 de 3" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).not.toBe("hidden");
    expect(tile).toHaveFocus();
  });
});

describe("rotas", () => {
  it("endereço desconhecido mostra página não encontrada", async () => {
    mockApi({});
    renderAt("/qualquer-coisa");
    expect(await screen.findByText("Página não encontrada")).toBeInTheDocument();
  });
});
