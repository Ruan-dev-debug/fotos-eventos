import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareSelfie } from "./image";

const original = new Blob(["original"], { type: "image/jpeg" });

describe("prepareSelfie", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sem suporte do navegador, envia o arquivo original", async () => {
    vi.stubGlobal("createImageBitmap", undefined);
    expect(await prepareSelfie(original)).toBe(original);
  });

  it("reduz fotos grandes para no máximo 1600 px e converte para JPEG", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 4000, height: 3000, close: vi.fn() }));
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb: BlobCallback, type: string) => cb(new Blob(["small"], { type })) };
    vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);
    const out = await prepareSelfie(original);
    expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
    expect(out).not.toBe(original);
    expect(out.type).toBe("image/jpeg");
  });

  it("não aumenta fotos pequenas", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 800, height: 600 }));
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb: BlobCallback) => cb(new Blob(["s"])) };
    vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);
    await prepareSelfie(original);
    expect([canvas.width, canvas.height]).toEqual([800, 600]);
  });

  it("se algo falhar (ex.: imagem corrompida), cai no arquivo original", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("corrompida")));
    expect(await prepareSelfie(original)).toBe(original);
  });
});
