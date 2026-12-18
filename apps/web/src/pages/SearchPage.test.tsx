import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { SearchResult } from "../api/client";
import { event, mockApi, renderAt } from "../test/helpers";

const slug = "formatura-medicina-2026";
const PATH = `/eventos/${slug}/buscar`;
const SEARCH = `POST /events/${slug}/search-by-selfie`;

const result = (ids: string[], complete = true): SearchResult => ({
  matches: ids.map((id, i) => ({ photoId: id, previewUrl: `/photos/${id}/preview`, similarity: 0.9 - i / 100 })),
  indexing: { photos: 10, indexed: complete ? 10 : 7, complete },
});

const selfieFile = () => new File([new Uint8Array([1, 2, 3])], "eu.jpg", { type: "image/jpeg" });

/** Escolhe a selfie, marca o consentimento e clica em buscar. */
async function sendSelfie(user = userEvent.setup()) {
  await user.upload(await screen.findByLabelText("Tirar ou escolher uma foto"), selfieFile());
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Buscar minhas fotos" }));
  return user;
}

const baseRoutes = { [`GET /events/${slug}`]: () => ({ event: event() }) };

describe("página do evento → busca", () => {
  it("tem o botão que leva à busca por selfie", async () => {
    mockApi({ ...baseRoutes, [`GET /events/${slug}/photos`]: () => ({ photos: [], page: 1, pageSize: 24, total: 0 }) });
    renderAt(`/eventos/${slug}`);
    expect(await screen.findByRole("link", { name: "Encontrar minhas fotos" })).toHaveAttribute("href", PATH);
  });
});

describe("escolher a selfie", () => {
  it("só libera a busca com selfie E consentimento", async () => {
    mockApi(baseRoutes);
    renderAt(PATH);
    const user = userEvent.setup();
    const btn = await screen.findByRole("button", { name: "Buscar minhas fotos" });
    expect(btn).toBeDisabled();

    await user.upload(screen.getByLabelText("Tirar ou escolher uma foto"), selfieFile());
    expect(screen.getByAltText("Sua selfie escolhida")).toBeInTheDocument();
    expect(btn).toBeDisabled();
    expect(screen.getByText(/Marque a concordância/)).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox"));
    expect(btn).toBeEnabled();
  });

  it("explica que a selfie não é guardada e permite trocar a foto", async () => {
    mockApi(baseRoutes);
    renderAt(PATH);
    const user = userEvent.setup();
    expect(await screen.findByText(/não é guardada/)).toBeInTheDocument();
    await user.upload(screen.getByLabelText("Tirar ou escolher uma foto"), selfieFile());
    await user.click(screen.getByRole("button", { name: "Trocar foto" }));
    expect(screen.queryByAltText("Sua selfie escolhida")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Tirar ou escolher uma foto")).toBeInTheDocument();
  });

  it("evento inexistente: mensagem amigável", async () => {
    mockApi({});
    renderAt("/eventos/nao-existe/buscar");
    expect(await screen.findByText("Evento não encontrado")).toBeInTheDocument();
  });
});

describe("resultados e seleção", () => {
  it("envia a selfie no campo certo e mostra só as fotos encontradas", async () => {
    let sent: FormData | undefined;
    mockApi({
      ...baseRoutes,
      [SEARCH]: (_url, init) => {
        sent = init?.body as FormData;
        return result(["a", "b", "c"]);
      },
    });
    renderAt(PATH);
    await sendSelfie();

    expect(await screen.findByText("Encontramos 3 fotos")).toBeInTheDocument();
    expect(sent).toBeInstanceOf(FormData);
    expect(sent!.get("selfie")).toBeInstanceOf(Blob);
    const imgs = screen.getAllByRole("img");
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual(
      expect.arrayContaining([expect.stringMatching(/\/photos\/a\/preview$/), expect.stringMatching(/\/photos\/c\/preview$/)]),
    );
    // similaridade é interna: não aparece para o cliente
    expect(screen.queryByText(/0[.,]9/)).not.toBeInTheDocument();
  });

  it("seleciona fotos, soma o total em reais, seleciona todas e limpa", async () => {
    mockApi({ ...baseRoutes, [SEARCH]: () => result(["a", "b", "c"]) });
    renderAt(PATH);
    const user = await sendSelfie();
    await screen.findByText("Encontramos 3 fotos");

    const bar = screen.getByRole("region", { name: "Resumo da seleção" });
    expect(bar).toHaveTextContent("Toque nas fotos");

    await user.click(screen.getByRole("button", { name: "Selecionar foto 1" }));
    expect(bar).toHaveTextContent("1 foto selecionada");
    expect(bar.textContent).toMatch(/R\$\s?15,00/);

    await user.click(screen.getByRole("button", { name: "Selecionar foto 2" }));
    expect(bar).toHaveTextContent("2 fotos selecionadas");
    expect(bar.textContent).toMatch(/R\$\s?30,00/);
    expect(screen.getByRole("button", { name: "Selecionar foto 2" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Selecionar foto 2" })); // desmarca
    expect(bar).toHaveTextContent("1 foto selecionada");

    await user.click(screen.getByRole("button", { name: "Selecionar todas" }));
    expect(bar).toHaveTextContent("3 fotos selecionadas");
    expect(bar.textContent).toMatch(/R\$\s?45,00/);

    await user.click(screen.getByRole("button", { name: "Limpar" }));
    expect(bar).toHaveTextContent("Toque nas fotos");
  });

  it("o pagamento ainda não existe: botão desativado, sem fingir que funciona", async () => {
    mockApi({ ...baseRoutes, [SEARCH]: () => result(["a"]) });
    renderAt(PATH);
    await sendSelfie();
    await screen.findByText("Encontramos 1 foto");
    expect(screen.getByRole("button", { name: "Ir para o pagamento" })).toBeDisabled();
  });

  it("a seleção fica guardada (só ids) ao recarregar a página", async () => {
    mockApi({ ...baseRoutes, [SEARCH]: () => result(["a", "b"]) });
    const first = renderAt(PATH);
    const user = await sendSelfie();
    await user.click(await screen.findByRole("button", { name: "Selecionar foto 2" }));
    expect(JSON.parse(sessionStorage.getItem(`fotos:selecao:${slug}`)!)).toEqual(["b"]);
    first.unmount();

    mockApi({ ...baseRoutes, [SEARCH]: () => result(["a", "b"]) });
    renderAt(PATH);
    await sendSelfie();
    expect(await screen.findByRole("button", { name: "Selecionar foto 2" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Selecionar foto 1" })).toHaveAttribute("aria-pressed", "false");
    expect(sessionStorage.getItem(`fotos:selecao:${slug}`)).not.toMatch(/selfie|blob/i);
  });

  it("foto ampliada permite selecionar e remover", async () => {
    mockApi({ ...baseRoutes, [SEARCH]: () => result(["a", "b"]) });
    renderAt(PATH);
    const user = await sendSelfie();
    await user.click(await screen.findByRole("button", { name: "Ampliar foto 2" }));
    const dialog = screen.getByRole("dialog", { name: "Foto 2 de 2" });

    await user.click(within(dialog).getByRole("button", { name: "Selecionar esta foto" }));
    expect(within(dialog).getByRole("button", { name: "Remover da seleção" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Selecionar foto 2" })).toHaveAttribute("aria-pressed", "true");
  });

  it("nenhuma foto encontrada: orienta e oferece outra selfie", async () => {
    mockApi({ ...baseRoutes, [SEARCH]: () => result([]) });
    renderAt(PATH);
    const user = await sendSelfie();
    expect(await screen.findByText("Não encontramos fotos suas por enquanto")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Resumo da seleção" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Usar outra selfie" }));
    expect(screen.getByRole("button", { name: "Buscar minhas fotos" })).toBeDisabled();
  });

  it("indexação incompleta: avisa e busca de novo reaproveitando a mesma selfie", async () => {
    let calls = 0;
    mockApi({
      ...baseRoutes,
      [SEARCH]: () => (++calls === 1 ? result(["a"], false) : result(["a", "b"], true)),
    });
    renderAt(PATH);
    const user = await sendSelfie();
    expect(await screen.findByText(/Ainda estamos processando/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Buscar de novo" }));
    expect(await screen.findByText("Encontramos 2 fotos")).toBeInTheDocument();
    expect(screen.queryByText(/Ainda estamos processando/)).not.toBeInTheDocument();
    expect(calls).toBe(2);
  });
});

describe("erros da busca", () => {
  it("problema na selfie: mostra a mensagem da API e pede outra selfie (sem repetir a mesma)", async () => {
    mockApi({
      ...baseRoutes,
      [SEARCH]: () =>
        new Response(JSON.stringify({ error: "Não encontramos um rosto na selfie. Tente com mais luz.", code: "no_face" }), { status: 422 }),
    });
    renderAt(PATH);
    const user = await sendSelfie();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não encontramos um rosto na selfie");
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Usar outra selfie" }));
    expect(screen.getByRole("button", { name: "Buscar minhas fotos" })).toBeDisabled();
  });

  it("servidor fora do ar: oferece tentar de novo com a mesma selfie", async () => {
    let calls = 0;
    mockApi({
      ...baseRoutes,
      [SEARCH]: () =>
        ++calls === 1 ? new Response(JSON.stringify({ error: "Busca por rosto indisponível no momento" }), { status: 503 }) : result(["a"]),
    });
    renderAt(PATH);
    const user = await sendSelfie();
    expect(await screen.findByRole("alert")).toHaveTextContent("indisponível");
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Encontramos 1 foto")).toBeInTheDocument();
  });

  it("muitas tentativas (429): mostra o aviso", async () => {
    mockApi({
      ...baseRoutes,
      [SEARCH]: () => new Response(JSON.stringify({ error: "Muitas tentativas. Aguarde um minuto e tente de novo." }), { status: 429 }),
    });
    renderAt(PATH);
    await sendSelfie();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Muitas tentativas"));
  });
});
