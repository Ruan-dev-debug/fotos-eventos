import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

// jsdom não implementa estes recursos
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

// jsdom não cria endereços temporários de arquivo
URL.createObjectURL = vi.fn(() => "blob:selfie-teste") as unknown as typeof URL.createObjectURL;
URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;
