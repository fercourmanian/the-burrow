import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parentDateLine, waitingLines } from '../client/src/screens/ParentHome.tsx';

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

describe("the parents' Today (2026-12-18)", () => {
  test('what waits for a parent: shop requests first, then a child done for the day, then letters', () => {
    const ask = { seq: 7, user_id: 'k1', name: 'Sam', item_name: 'un helado', price: 15, at: '2026-12-18T20:00:00Z', balance: 12 };
    const family = { day: '2026-12-18', current_part: 'afternoon', lists: [
      { id: 'k1', name: 'Sam', glyph: 'S', done: 3, total: 11 },
      { id: 'k2', name: 'Ada', glyph: 'A', done: 9, total: 9 },
      { id: 'k3', name: 'Lou', glyph: 'L', done: 0, total: 0 },
    ] } as never;
    const lines = waitingLines([ask], family, 2);
    expect(lines.map((l) => l.title)).toEqual(['Sam pide un helado', 'Ada terminó todo', 'Tenés 2 cartas sin leer']);
    expect(lines[0]!.detail).toBe('15 monedas · tiene 12');
    expect(lines[0]!.ask?.seq).toBe(7);
    expect(lines[2]!.href).toBe('/owlery');
    expect(waitingLines([], null, 1)[0]!.title).toBe('Tenés 1 carta sin leer');
    expect(waitingLines([], null)).toEqual([]);
  });

  test('the date line raises only its first letter', () => {
    const line = parentDateLine(new Date('2026-12-18T15:00:00-03:00'));
    expect(line.charAt(0)).toBe(line.charAt(0).toLocaleUpperCase('es'));
    expect(line).toMatch(/diciembre/);
    expect(line).not.toContain('·');
  });

  test('an admin lands on it, a child keeps Home; the parent phone has no perch', () => {
    const app = source('client/src/App.tsx');
    expect(app).toContain("me.role === 'admin' ? <ParentHome");
    expect(app).toMatch(/me\.role === 'admin' \? null : \(\s*<PerchBell/);
    const css = source('client/src/screens/parent.css');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/transition:[^;]*background/);
  });

  test('the portal map state carries the weather the wall shows', () => {
    expect(source('server/modules/map/index.ts')).toContain("...(sky ? { weather: sky } : {})");
  });
});
