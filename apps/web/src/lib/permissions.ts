// Pure helpers (unit-tested). UI hiding is a convenience only — the API enforces every permission.
export interface MenuModule {
  code: string;
  name: string;
  route: string;
  icon?: string;
}
export interface MenuGroup {
  code: string;
  name: string;
  icon?: string;
  modules: MenuModule[];
}
export const hasPermission = (
  perms: string[] | Set<string>,
  key: string | string[],
  all = false,
) => {
  const set = perms instanceof Set ? perms : new Set(perms);
  const keys = Array.isArray(key) ? key : [key];
  return all ? keys.every((k) => set.has(k)) : keys.some((k) => set.has(k));
};
export const filterMenu = (menu: MenuGroup[], q: string): MenuGroup[] => {
  const s = q.trim().toLowerCase();
  if (!s) return menu;
  return menu
    .map((g) => ({
      ...g,
      modules: g.modules.filter(
        (m) => m.name.toLowerCase().includes(s) || g.name.toLowerCase().includes(s),
      ),
    }))
    .filter((g) => g.modules.length);
};
export const firstRoute = (menu: MenuGroup[]) => menu[0]?.modules[0]?.route || '/';
