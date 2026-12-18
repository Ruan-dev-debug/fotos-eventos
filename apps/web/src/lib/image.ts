const MAX_SIDE = 1600;

/**
 * Reduz a selfie antes de enviar (fotos de celular têm vários MB), já com a orientação certa.
 * Se o navegador não conseguir, envia o arquivo original: o servidor também ajusta.
 */
export async function prepareSelfie(file: Blob): Promise<Blob> {
  try {
    if (typeof createImageBitmap !== "function") return file;
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return out && out.size > 0 ? out : file;
  } catch {
    return file;
  }
}
