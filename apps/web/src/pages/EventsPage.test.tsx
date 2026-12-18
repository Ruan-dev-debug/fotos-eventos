import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { event, mockApi, renderAt } from "../test/helpers";

describe("página inicial", () => {
  it("mostra os eventos com data, local e preço, e cada um leva à sua página", async () => {
    mockApi({
      "GET /events": () => ({
        events: [event(), event({ id: "e2", name: "Casamento Ana e Bia", slug: "casamento", location: null, pricePerPhoto: 990 })],
      }),
    });
    renderAt("/");
    expect(screen.getByRole("status")).toHaveTextContent("Carregando eventos");
    const link = await screen.findByRole("link", { name: /Formatura Medicina 2026/ });
    expect(link).toHaveAttribute("href", "/eventos/formatura-medicina-2026");
    expect(link).toHaveTextContent("20 de dezembro de 2026 · Centro de Convenções");
    expect(link).toHaveTextContent("R$");
    expect(screen.getByRole("link", { name: /Casamento Ana e Bia/ })).toHaveTextContent("9,90");
  });

  it("sem eventos: mensagem amigável", async () => {
    mockApi({ "GET /events": () => ({ events: [] }) });
    renderAt("/");
    expect(await screen.findByText("Nenhum evento disponível por enquanto")).toBeInTheDocument();
  });

  it("erro: mostra a mensagem e deixa tentar de novo", async () => {
    let fail = true;
    mockApi({
      "GET /events": () =>
        fail ? new Response(JSON.stringify({ error: "Servidor fora do ar" }), { status: 503 }) : { events: [event()] },
    });
    renderAt("/");
    expect(await screen.findByRole("alert")).toHaveTextContent("Servidor fora do ar");
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /Formatura/ })).toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
