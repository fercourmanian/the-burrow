import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { kidRows, markDetail, KID_ROWS_MOST } from '../client/src/screens/ParentKids.tsx';

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
const kid = (over: Record<string, unknown> = {}) => ({ id: 'k1', name: 'Sam', glyph: 'S', done: 1, total: 4, habits: [], zones: [], open: [], ...over }) as never;

describe("the parents' Chicos page (2026-12-18)", () => {
  test("a child's card lists the part that is now, left to do first", () => {
    const list = kidRows(kid({
      habits: [{ id: 'teeth', name: 'Lavarse los dientes', picture: 'teeth', streak: 2, parts: [{ part: 'afternoon', state: 'done' }, { part: 'evening', state: 'open' }] }],
      zones: [{ id: 'z1', name: 'Living zone', picture: 'toys', parts: [{ part: 'afternoon', state: 'open' }] }],
      open: [
        { id: 'read', name: 'Leer 15 minutos', picture: 'book', part: 'afternoon', sent_back: false },
        { id: 'bed', name: 'Hacer la cama', picture: 'bed', part: 'morning', sent_back: false },
      ],
    }), 'afternoon');
    expect(list.title).toBe('Tarde · ahora');
    expect(list.rows.map((r) => r.name)).toEqual(['Living', 'Leer 15 minutos', 'Lavarse los dientes']);
    expect(list.rows.at(-1)!.done).toBe(true);
    expect(list.rows.at(-1)!.markable).toBe(false);
  });

  test('with nothing left now, the card shows what is still open; long lists say how many more', () => {
    const open = Array.from({ length: KID_ROWS_MOST + 2 }, (_, i) => ({ id: `t${i}`, name: `Tarea ${i}`, picture: 'book', part: 'morning', sent_back: false }));
    const list = kidRows(kid({ open }), 'evening');
    expect(list.title).toBe('Pendientes');
    expect(list.rows).toHaveLength(KID_ROWS_MOST);
    expect(list.more).toBe(2);
  });

  test('a habit another module keeps is never marked from here', () => {
    const list = kidRows(kid({ habits: [{ id: 'verse', name: 'Repaso', picture: 'book', streak: 0, href: '/scriptorium', parts: [{ part: 'anytime', state: 'open' }] }] }), 'morning');
    expect(list.rows[0]!.markable).toBe(false);
  });

  test('the mark sheet says what the task pays', () => {
    expect(markDetail('afternoon', 2)).toBe('Tarde · gana 2 monedas');
    expect(markDetail('evening', 1)).toBe('Noche · gana 1 moneda');
    expect(markDetail('morning', null)).toBe('Mañana');
  });

  test('wiring: /chicos opens the page for a parent; marks go through the tasks API for the child', () => {
    const app = source('client/src/App.tsx');
    expect(app).toContain("path === '/chicos' && me.role === 'admin' ? (\n      <ParentKids");
    const page = source('client/src/screens/ParentKids.tsx');
    expect(page).toContain("api.tasksRequest('/marks', 'POST', { task_id: row.id, user_id: kid.id");
    expect(page).toContain('Queda anotado que lo marcó');
    expect(page).toContain('sendHand(');
    const css = source('client/src/screens/parent.css');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/rgba?\(/);
    expect(css).not.toMatch(/transition:[^;]*background/);
  });
});
