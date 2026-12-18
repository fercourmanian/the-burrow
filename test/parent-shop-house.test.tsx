import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dinnerDayWord, itemLine } from '../client/src/screens/ParentShopping.tsx';
import { firstRoom, floorLights, litWords, spellVerb } from '../client/src/screens/ParentHouse.tsx';

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

describe("the parents' Compras and La casa (2026-12-18)", () => {
  test('a dinner day reads Hoy, Mañana, then its weekday', () => {
    expect(dinnerDayWord('2026-12-18', '2026-12-18')).toBe('Hoy');
    expect(dinnerDayWord('2026-12-19', '2026-12-18')).toBe('Mañana');
    expect(dinnerDayWord('2026-12-20', '2026-12-18')).toBe('Dom');
    expect(dinnerDayWord('2026-12-23', '2026-12-18')).toBe('Mié');
  });

  test('a list line says the amount and who asked', () => {
    expect(itemLine({ qty_note: '2 litros', added_by_name: 'Ada', requesters: [] })).toBe('2 litros · pidió Ada');
    expect(itemLine({ qty_note: null, added_by_name: 'Ada', requesters: ['Sam', 'Ada', 'Lou'] })).toBe('pidieron Ada, Sam y Lou');
    expect(itemLine({ qty_note: ' ', added_by_name: '', requesters: [] })).toBe('');
  });

  test('lights are counted per floor; a floor with no light is left out', () => {
    const d = (entity_id: string, floor: 1 | 2, state: string, kind = 'light') => ({ entity_id, floor, state, kind }) as never;
    const floors = floorLights([d('light.a', 1, 'on'), d('light.b', 1, 'off'), d('switch.c', 2, 'on', 'switch')]);
    expect(floors).toHaveLength(1);
    expect(floors[0]!.name).toBe('Planta baja');
    expect(floors[0]!.lit).toHaveLength(1);
    expect(litWords(0)).toBe('Todo apagado');
    expect(litWords(1)).toBe('1 luz prendida');
    expect(litWords(8)).toBe('8 luces prendidas');
  });

  test('a scene is cast with the verb of its domain; the speaker shown first is the one playing', () => {
    expect(spellVerb('scene.movie')).toBe('scene.turn_on');
    expect(spellVerb('script.bed')).toBe('script.turn_on');
    expect(spellVerb('automation.x')).toBe('automation.trigger');
    expect(spellVerb('light.x')).toBeNull();
    const r = (id: string, state: string, playable = true) => ({ id, state, playable }) as never;
    expect(firstRoom([r('a', 'Idle'), r('b', 'Playing')], 'a')!.id).toBe('b');
    expect(firstRoom([r('a', 'Idle'), r('b', 'Paused')], 'b')!.id).toBe('b');
    expect(firstRoom([r('a', 'Offline', false), r('b', 'Idle')], null)!.id).toBe('b');
    expect(firstRoom([], null)).toBeNull();
  });

  test('wiring: a parent gets these pages; a child keeps the full Grocery page', () => {
    const app = source('client/src/App.tsx');
    expect(app).toContain("me.role === 'admin' ? <ParentShopping key={me.id} /> : <Grocery me={me} />");
    expect(app).toContain("path === '/casa' && me.role === 'admin' ? (\n      <ParentHouse");
    const css = source('client/src/screens/parent.css');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/transition:[^;]*background/);
  });
});
