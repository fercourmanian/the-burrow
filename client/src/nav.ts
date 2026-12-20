import type { NavItem } from './api.ts';
import type { IconName } from './icons.tsx';

/**
 * THE MENU, GROUPED — the desk sidebar and the phone's More sheet.
 *
 * The server still sends one flat list (`navigation()`), sorted by `order`, and
 * the server still decides who sees what. This file only decides where each
 * door hangs. It can never hide one: a place it has not been told about lands
 * in the last group, so a module added to the registry tomorrow has a door the
 * day it ships (the no-module-lost check in `test/home-nav-groups.test.ts`).
 */
export const NAV_GROUPS: readonly { id: string; title: string | null; hrefs: readonly string[] }[] = [
  { id: 'today', title: null, hrefs: ['/'] },
  { id: 'scripture', title: 'Escritura y memoria', hrefs: ['/remembrall'] },
  { id: 'house', title: 'La casa', hrefs: ['/calendar', '/map', '/music', '/tasks', '/grocery', '/wall-settings'] },
  { id: 'together', title: 'Juntos', hrefs: ['/owlery', '/pensieve', '/family'] },
];

/** The Keeper's door hangs at the foot, apart from the family's places. */
export const KEEPER_HREF = '/admin';

export type NavGroup = { id: string; title: string | null; items: NavItem[] };

export function groupNavigation(nav: readonly NavItem[]): { groups: NavGroup[]; keeper: NavItem | null } {
  const byHref = new Map(nav.map((item) => [item.href, item]));
  const placed = new Set<string>([KEEPER_HREF]);
  const groups: NavGroup[] = NAV_GROUPS.map((group) => {
    const items = group.hrefs.flatMap((href) => {
      const item = byHref.get(href);
      if (!item) return [];
      placed.add(href);
      return [item];
    });
    return { id: group.id, title: group.title, items };
  });
  const strays = nav.filter((item) => !placed.has(item.href));
  if (strays.length > 0) groups[groups.length - 1]!.items.push(...strays);
  return {
    groups: groups.filter((group) => group.items.length > 0),
    keeper: byHref.get(KEEPER_HREF) ?? null,
  };
}

const NAV_ICON: Record<string, IconName> = {
  '/': 'home',
  '/remembrall': 'orb',
  '/calendar': 'cal',
  '/wall-settings': 'tv',
  '/map': 'map',
  '/music': 'music',
  '/tasks': 'broom',
  '/grocery': 'basket',
  '/owlery': 'letter',
  '/pensieve': 'basin',
  '/family': 'people',
  '/admin': 'key',
  '/chicos': 'people',
  '/casa': 'bulb',
};

export function navIcon(href: string): IconName {
  return NAV_ICON[href] ?? 'dot';
}

/** Home is called Today everywhere the family reads it. */
export function navLabel(item: Pick<NavItem, 'href' | 'label'>): string {
  return item.href === '/' ? 'Hoy' : item.label;
}

/**
 * THE PHONE BAR: four places and More — five slots.
 */
export const MOBILE_PINNED_HREFS = ['/', '/remembrall', '/tasks', '/owlery'] as const;

/** One short word each, so no label is cut short on a 320px phone. */
export const BAR_LABELS: Record<(typeof MOBILE_PINNED_HREFS)[number], string> = {
  '/': 'Hoy',
  '/remembrall': 'Repaso',
  '/tasks': 'Tareas',
  '/owlery': 'Cartas',
};

/**
 * THE PARENTS' BAR (2026-12-18): a parent runs the house from the phone, so the four places are
 * the day, the children, the shopping and the house; the rest (calendar, review, letters, the
 * family and the wall's settings) waits in More. A child keeps the bar above.
 */
export const PARENT_PINNED_HREFS = ['/', '/chicos', '/grocery', '/casa'] as const;

export const PARENT_BAR_LABELS: Record<(typeof PARENT_PINNED_HREFS)[number], string> = {
  '/': 'Hoy',
  '/chicos': 'Chicos',
  '/grocery': 'Compras',
  '/casa': 'Casa',
};

/** The parents' own places that the server's list does not carry; the bar draws them for an admin only. */
export const PARENT_PLACES: Record<'/chicos' | '/casa', string> = { '/chicos': 'Chicos', '/casa': 'La casa' };

/** One row of the parents' More sheet: where it goes, its words and what it holds. */
export type ParentMoreRow = { href: string; label: string; detail: string; icon: IconName };
export type ParentMoreGroup = { id: string; title: string; rows: ParentMoreRow[] };

/**
 * THE PARENTS' MORE (2026-12-18, approved mockup var/mockup-padres-2026-12-18.html): the
 * everyday places, the house's settings, then every other door the server sent, so More never
 * loses one. A row is drawn only when the server's list carries its place (or, for the task
 * lists, the tasks module).
 */
export function parentMoreGroups(nav: readonly NavItem[]): ParentMoreGroup[] {
  const has = new Set(nav.map((item) => item.href));
  const pick = (rows: (ParentMoreRow & { needs: string })[]) => rows.filter((r) => has.has(r.needs)).map(({ needs: _n, ...row }) => row);
  const daily = pick([
    { href: '/calendar', needs: '/calendar', label: 'Calendario', detail: 'Mes y semana de la familia', icon: 'cal' },
    { href: '/remembrall', needs: '/remembrall', label: 'Repaso', detail: 'Tus versículos y tarjetas', icon: 'orb' },
    { href: '/owlery', needs: '/owlery', label: 'Cartas', detail: 'Las cartas de la familia', icon: 'letter' },
  ]);
  const settings = pick([
    { href: '/admin', needs: '/admin', label: 'La familia', detail: 'Personas, colores y claves', icon: 'key' },
    { href: '/tasks/family', needs: '/tasks', label: 'Tareas', detail: 'Las listas y las zonas de cada chico', icon: 'broom' },
    { href: '/wall-settings', needs: '/wall-settings', label: 'La pared', detail: 'Fotos, cenas, monedas y la tienda', icon: 'tv' },
  ]);
  const used = new Set<string>(['/', ...PARENT_PINNED_HREFS, '/calendar', '/remembrall', '/owlery', '/admin', '/tasks', '/wall-settings']);
  const known: Record<string, { label?: string; detail: string }> = {
    '/map': { label: 'El mapa', detail: 'El plano de la casa, piso por piso' },
    '/music': { detail: 'Elegir qué suena y dónde' },
    '/pensieve': { detail: 'Las fotos de este día' },
    '/family': { label: 'Perfiles', detail: 'Cumpleaños y cómo está cada uno' },
  };
  const others = nav.filter((item) => !used.has(item.href)).map((item) => ({
    href: item.href, label: known[item.href]?.label ?? navLabel(item), detail: known[item.href]?.detail ?? '', icon: navIcon(item.href),
  }));
  return [
    { id: 'daily', title: 'Todos los días', rows: daily },
    { id: 'settings', title: 'Ajustes de la casa', rows: settings },
    { id: 'others', title: 'Otros lugares', rows: others },
  ].filter((group) => group.rows.length > 0);
}
