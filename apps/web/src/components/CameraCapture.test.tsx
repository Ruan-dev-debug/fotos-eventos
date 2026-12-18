import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CameraCapture } from "./CameraCapture";

function fakeStream() {
  const stop = vi.fn();
  return { stop, stream: { getTracks: () => [{ stop }] } as unknown as MediaStream };
}

function setMediaDevices(getUserMedia: () => Promise<MediaStream>) {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
}

describe("câmera", () => {
  it("abre a câmera, tira a foto e desliga a câmera ao sair", async () => {
    const { stop, stream } = fakeStream();
    setMediaDevices(() => Promise.resolve(stream));
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, value: 640 });
    Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, value: 480 });
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
    HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => cb(new Blob(["x"], { type: "image/jpeg" }))) as never;

    const onCapture = vi.fn();
    const { unmount } = render(<CameraCapture onCapture={onCapture} onCancel={() => undefined} />);
    const btn = await screen.findByRole("button", { name: "Tirar foto" });
    await waitFor(() => expect(btn).toBeEnabled());
    await userEvent.click(btn);
    expect(onCapture).toHaveBeenCalledWith(expect.any(Blob));

    expect(stop).not.toHaveBeenCalled();
    act(() => unmount());
    expect(stop).toHaveBeenCalled();
  });

  it("permissão negada: mensagem clara e saída", async () => {
    setMediaDevices(() => Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" })));
    const onCancel = vi.fn();
    render(<CameraCapture onCapture={() => undefined} onCancel={onCancel} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("não permitiu o uso da câmera");
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("se sair antes de a câmera abrir, desliga mesmo assim", async () => {
    const { stop, stream } = fakeStream();
    let resolve!: (s: MediaStream) => void;
    setMediaDevices(() => new Promise((r) => (resolve = r)));
    const { unmount } = render(<CameraCapture onCapture={() => undefined} onCancel={() => undefined} />);
    unmount();
    await act(async () => resolve(stream));
    expect(stop).toHaveBeenCalled();
  });
});
