// Icon search against the public Iconify API (https://iconify.design). Only the search text and the icon set are sent.
const BASE = 'https://api.iconify.design';

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${BASE}${path}`);
  if (!r.ok) throw new Error('Icon search is unavailable right now');
  return (await r.json()) as T;
}

export const iconifyService = {
  /** With a search text: matching icons of the set. Without: the first icons of the set, to browse. */
  search: async (query: string, prefix: string): Promise<string[]> => {
    if (query) {
      const d = await get<{ icons?: string[] }>(
        `/search?query=${encodeURIComponent(query)}&limit=96&prefix=${encodeURIComponent(prefix)}`,
      );
      return d.icons ?? [];
    }
    const d = await get<{ uncategorized?: string[]; categories?: Record<string, string[]> }>(
      `/collection?prefix=${encodeURIComponent(prefix)}&chars=0`,
    );
    const names = [...(d.uncategorized ?? []), ...Object.values(d.categories ?? {}).flat()];
    return [...new Set(names)].slice(0, 160).map((n) => `${prefix}:${n}`);
  },
};
