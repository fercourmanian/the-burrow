import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TasksBoard } from '../client/src/api.ts';
import { rowsPerPart, WallTasksBoard, zoneName } from '../client/src/wall/views/WallTasksBoard.tsx';

const item = (id: string, name: string, part: 'morning' | 'afternoon' | 'evening', done = false) =>
  ({ id, name, picture: 'bed', part, day: '2026-12-18', done, state: done ? 'done' : 'to_do', steps: [], note: null, habit: false, flame: false, your_turn: false, repeat: 'every day' }) as unknown as TasksBoard['lists'][number]['items'][number];

const board = (items: TasksBoard['lists'][number]['items']): TasksBoard => ({
  day: '2026-12-18', current_part: 'morning',
  lists: [{ id: 'u1', name: 'Alma', glyph: 'A', items, koin: { balance: 7, waiting: 0, newest: null } }],
});
const draw = (b: TasksBoard) => renderToStaticMarkup(createElement(WallTasksBoard, { board: b, onFace: () => {}, onParent: () => {} }));

describe('the wall tasks board', () => {
  test('a zone task shows its room and a "zona" tag, never the word zone', () => {
    expect(zoneName('Cocina zone')).toEqual({ name: 'Cocina', zone: true });
    expect(zoneName('Tender la cama')).toEqual({ name: 'Tender la cama', zone: false });
    const html = draw(board([item('t1', 'Cocina zone', 'morning')]));
    expect(html).toContain('>Cocina<');
    expect(html).toContain('>zona<');
    expect(html).not.toContain('Cocina zone');
  });

  test('every part shows in its own column, done tasks stay in place, and the part that is now says ahora', () => {
    const html = draw(board([item('a', 'Uno', 'morning', true), item('b', 'Dos', 'afternoon'), item('c', 'Tres', 'evening')]));
    expect(html).toContain('Mañana<em class="twb-now">ahora</em>');
    expect(html).toContain('Tarde');
    expect(html).toContain('Noche');
    expect(html).toContain('<b>1</b> de 3');
    expect(html).toMatch(/twb-row is-done/);
    expect(html).toContain('aria-label="7 monedas"');
  });

  test('all done reads "¡Listo por hoy!" in place of the parts', () => {
    const html = draw(board([item('a', 'Uno', 'morning', true), item('b', 'Dos', 'evening', true)]));
    expect(html).toContain('¡Listo por hoy, Alma!');
    expect(html).toContain('Las 2 cosas hechas.');
    expect(html).not.toContain('twb-parts');
  });

  test('a part with more rows than its card holds counts the rest, and the rows budget shrinks with more children', () => {
    expect(rowsPerPart(2)).toBe(5);
    expect(rowsPerPart(1)).toBeGreaterThan(rowsPerPart(3));
    const many = Array.from({ length: 12 }, (_, i) => item(`m${i}`, `Cosa ${i}`, 'morning'));
    const html = draw(board(many));
    const rows = rowsPerPart(1);
    expect(html).toContain(`y ${12 - rows + 1} más`);
    expect(html).toContain(`${12 - rows} más · tocá mi cara`);
  });

  test('rows are the wall touch size, 64 px, and so are the parents buttons', async () => {
    const css = await Bun.file(new URL('../client/src/wall/views/wall-tasks-board.css', import.meta.url)).text();
    expect(css).toMatch(/\.twb-row \{[^}]*height: 64px;/);
    expect(css).toMatch(/\.twb-parent \{[^}]*width: 64px; height: 64px;/);
  });
});
