import { describe, expect, it } from 'vitest';
import { filterMenu, firstRoute, hasPermission } from '../lib/permissions';

const menu = [
  {
    code: 'administration',
    name: 'Administration',
    modules: [
      { code: 'role', name: 'Roles & Rights', route: '/admin/roles' },
      { code: 'branch', name: 'Branches', route: '/admin/branches' },
    ],
  },
  {
    code: 'reports',
    name: 'Reports',
    modules: [{ code: 'report', name: 'Reports', route: '/reports' }],
  },
];
describe('permissions', () => {
  it('denies by default', () => {
    expect(hasPermission([], 'role.view')).toBe(false);
    expect(hasPermission(['role.view'], 'role.add')).toBe(false);
  });
  it('any vs all', () => {
    expect(hasPermission(['a.view'], ['a.view', 'b.view'])).toBe(true);
    expect(hasPermission(['a.view'], ['a.view', 'b.view'], true)).toBe(false);
  });
  it('filters menu by search and drops empty groups', () => {
    expect(filterMenu(menu, 'branch').map((g) => g.code)).toEqual(['administration']);
    expect(filterMenu(menu, 'branch')[0].modules).toHaveLength(1);
    expect(filterMenu(menu, '')).toHaveLength(2);
    expect(filterMenu(menu, 'zzz')).toHaveLength(0);
  });
  it('first route', () => {
    expect(firstRoute(menu)).toBe('/admin/roles');
    expect(firstRoute([])).toBe('/');
  });
});
