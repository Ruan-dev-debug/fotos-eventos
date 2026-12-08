import sharp from "sharp";

/** Formatos aceitos no upload (verificados pelo conteúdo do arquivo, não pelo nome). */
export const ALLOWED_FORMATS = ["jpeg", "png", "webp"] as const;
export type ImageFormat = (typeof ALLOWED_FORMATS)[number];

export class InvalidImageError extends Error {}

export interface ImageInfo {
  format: ImageFormat;
  width: number;
  height: number;
}

/** Lê o arquivo de verdade para confirmar que é uma imagem JPEG, PNG ou WebP. */
export async function inspectImage(data: Buffer): Promise<ImageInfo> {
  try {
    const meta = await sharp(data).metadata();
    const format = meta.format as ImageFormat | undefined;
    if (!format || !ALLOWED_FORMATS.includes(format) || !meta.width || !meta.height) {
      throw new InvalidImageError("Formato não suportado (use JPEG, PNG ou WebP)");
    }
    return { format, width: meta.width, height: meta.height };
  } catch (err) {
    if (err instanceof InvalidImageError) throw err;
    throw new InvalidImageError("Arquivo não é uma imagem válida");
  }
}

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Marca d'água repetida na diagonal, legível tanto em fundo claro quanto escuro. */
function watermarkSvg(width: number, height: number, text: string): Buffer {
  const fontSize = Math.max(18, Math.round(Math.min(width, height) / 12));
  const tileW = Math.round(fontSize * (text.length * 0.75 + 4));
  const tileH = Math.round(fontSize * 4);
  const label = escapeXml(text);

  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs>
    <pattern id="wm" width="${tileW}" height="${tileH}" patternUnits="userSpaceOnUse" patternTransform="rotate(-30)">
      <text x="${tileW / 2}" y="${tileH / 2}" text-anchor="middle" dominant-baseline="middle"
            font-family="sans-serif" font-size="${fontSize}" font-weight="bold"
            fill="white" fill-opacity="0.55" stroke="black" stroke-opacity="0.35" stroke-width="${Math.max(1, fontSize / 24)}">${label}</text>
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="url(#wm)"/>
</svg>`);
}

export interface PreviewOptions {
  watermarkText: string;
  /** Maior lado da prévia, em pixels. */
  maxSize?: number;
}

/**
 * Gera a prévia pública: corrige a orientação pelo EXIF, reduz, aplica a marca d'água
 * e exporta em JPEG SEM metadados (sem GPS, câmera etc.). O original nunca é alterado.
 */
export async function makePreview(original: Buffer, opts: PreviewOptions): Promise<Buffer> {
  const maxSize = opts.maxSize ?? 1600;

  const resized = await sharp(original)
    .rotate() // aplica a orientação do EXIF
    .resize({ width: maxSize, height: maxSize, fit: "inside", withoutEnlargement: true })
    .toBuffer({ resolveWithObject: true });

  const { width, height } = resized.info;

  return sharp(resized.data)
    .composite([{ input: watermarkSvg(width, height, opts.watermarkText), top: 0, left: 0 }])
    .jpeg({ quality: 72, mozjpeg: true })
    .toBuffer(); // sharp remove metadados por padrão
}
