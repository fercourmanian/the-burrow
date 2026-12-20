import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MobileNavigation } from '../client/src/App.tsx';
import type { NavItem } from '../client/src/api.ts';
import { parentMoreGroups } from '../client/src/nav.ts';
import { MODULES, navigation } from '../server/modules/index.ts';

const NAV = navigation(MODULES, { admin: true, family: true }) as NavItem[];

describe("the parents' More (2026-12-18)", () => {
  test('the everyday places, the house settings, then every other door', () => {
    const groups = parentMoreGroups([...NAV, { href: '/wall-settings', label: 'La pared' } as NavItem, { href: '/admin', label: 'Keeper' } as NavItem]);
    expect(groups.map((g) => g.title)).toEqual(['Todos los días', 'Ajustes de la casa', 'Otros lugares']);
    expect(groups[0]!.rows.map((r) => r.label)).toEqual(['Calendario', 'Repaso', 'Cartas']);
    expect(groups[1]!.rows.map((r) => r.href)).toEqual(['/admin', '/tasks/family', '/wall-settings']);
    const reached = new Set(groups.flatMap((g) => g.rows.map((r) => r.href)));
    const pinned = new Set(['/', '/grocery']);
    for (const item of NAV) {
      if (pinned.has(item.href)) continue;
      const href = item.href === '/tasks' ? '/tasks/family' : item.href;
      expect(reached.has(href)).toBe(true);
    }
  });

  test('a row is drawn only for a place the server sent', () => {
    const groups = parentMoreGroups([{ href: '/calendar', label: 'El Calendario' } as NavItem]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.rows.map((r) => r.href)).toEqual(['/calendar']);
  });

  test('a parent sees the flat More with Cerrar sesión; a child keeps the full list', () => {
    const props = { nav: NAV, path: '/', open: true, onOpenChange: () => undefined, onNavigate: () => undefined, onSignOut: () => undefined };
    const parent = renderToStaticMarkup(createElement(MobileNavigation, { ...props, role: 'admin' }));
    expect(parent).toContain('parent-more');
    expect(parent).toContain('Cerrar sesión');
    expect(parent).toContain('Ajustes de la casa');
    const child = renderToStaticMarkup(createElement(MobileNavigation, { ...props, nav: navigation(MODULES, { admin: false, family: true }) as NavItem[], role: 'member' }));
    expect(child).not.toContain('parent-more');
    expect(child).toContain('Toda la Madriguera');
  });
});
