/** "Formatura Medicina 2026!" -> "formatura-medicina-2026" */
export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // remove acentos
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** Gera um slug único: se "meu-evento" existir, tenta "meu-evento-2", "-3"... */
export async function uniqueSlug(base: string, exists: (slug: string) => Promise<boolean>): Promise<string> {
  const root = slugify(base) || "evento";
  let slug = root;
  for (let n = 2; await exists(slug); n++) {
    slug = `${root}-${n}`;
  }
  return slug;
}
