import { describe, expect, test } from 'bun:test';
import { easterSunday, HOUSE_SEASONS, seasonOn, SEASON_MARKS } from '../shared/seasons.ts';

const FAMILY = [
  { name: 'Papá', birthday: '1980-12-31' },
  { name: 'Mamá', birthday: '1979-12-14' },
  { name: 'Fran', birthday: '2017-05-01' },
  { name: 'Joaco', birthday: '2019-08-12' },
];
const name = (day: string, people = FAMILY) => seasonOn(day, people).name;

describe('the house seasons', () => {
  test('Easter Sunday by the computus, checked against known years', () => {
    expect(easterSunday(2024)).toEqual({ m: 3, d: 31 });
    expect(easterSunday(2025)).toEqual({ m: 4, d: 20 });
    expect(easterSunday(2026)).toEqual({ m: 4, d: 5 });
    expect(easterSunday(2027)).toEqual({ m: 3, d: 28 });
    expect(easterSunday(2038)).toEqual({ m: 4, d: 25 });
  });

  test('every time of year starts and ends on its agreed day', () => {
    const none: never[] = [];
    for (const [day, want] of [
      ['2027-01-06', 'navidad'], ['2027-01-07', 'verano'], ['2027-02-15', 'verano'], ['2027-02-16', 'cole'],
      ['2027-03-15', 'cole'], ['2027-03-16', 'otono'], ['2027-06-17', 'otono'], ['2027-06-21', 'invierno'],
      ['2027-09-20', 'invierno'], ['2027-09-21', 'primavera'], ['2026-12-07', 'primavera'], ['2026-12-08', 'navidad'],
    ] as const) expect(name(day, none), day).toBe(want);
  });

  test('the holidays, each from its first day to its last', () => {
    const none: never[] = [];
    expect(name('2027-03-20', none)).toBe('otono');     // the Saturday before Palm Sunday 2027
    expect(name('2027-03-21', none)).toBe('pascuas');   // Palm Sunday
    expect(name('2027-03-28', none)).toBe('pascuas');   // Easter
    expect(name('2027-03-29', none)).toBe('otono');
    expect(name('2026-10-24', none)).toBe('primavera');
    expect(name('2026-10-25', none)).toBe('halloween');
    expect(name('2026-10-31', none)).toBe('halloween');
    expect(name('2026-11-01', none)).toBe('primavera');
    for (const day of ['2027-05-19', '2027-05-25', '2027-06-18', '2027-06-20', '2027-07-07', '2027-07-09']) expect(name(day, none), day).toBe('patrias');
    for (const day of ['2027-05-18', '2027-05-26', '2027-06-21', '2027-07-06', '2027-07-10']) expect(name(day, none), day).not.toBe('patrias');
  });

  test('a birthday comes first, a holiday next, the time of year last', () => {
    expect(seasonOn('2027-05-01', FAMILY)).toEqual({ name: 'cumple', words: '¡Feliz cumple, Fran!', mark: 'cake' });
    expect(name('2026-12-14')).toBe('cumple');           // Mamá's, inside Navidad
    expect(name('2026-12-31')).toBe('cumple');           // Papá's, inside Navidad
    expect(name('2026-12-30')).toBe('navidad');
    expect(name('2027-08-12')).toBe('cumple');           // Joaco's, in winter
    expect(seasonOn('2027-05-01', [...FAMILY, { name: 'Ana López', birthday: '1990-05-01' }]).words).toBe('¡Feliz cumple, Fran y Ana!');
  });

  test('the greetings count the days to Christmas and name the day itself', () => {
    expect(seasonOn('2026-12-17').words).toBe('Faltan 8 días para Navidad');
    expect(seasonOn('2026-12-23').words).toBe('Faltan 2 días para Navidad');
    expect(seasonOn('2026-12-24').words).toBe('¡Mañana es Navidad!');
    expect(seasonOn('2026-12-25').words).toBe('¡Feliz Navidad!');
    expect(seasonOn('2027-01-01').words).toBe('¡Feliz año nuevo!');
    expect(seasonOn('2027-05-25').words).toBe('¡Feliz 25 de Mayo!');
    expect(seasonOn('2027-07-09').words).toBe('¡Feliz Día de la Independencia!');
  });

  test('a 29 February birthday is kept on the 28th in a year without one', () => {
    const leap = [{ name: 'Lu', birthday: '2016-02-29' }];
    expect(name('2027-02-28', leap)).toBe('cumple');
    expect(name('2028-02-28', leap)).toBe('cole');
    expect(name('2028-02-29', leap)).toBe('cumple');
  });

  test('every day of a year has a season with a greeting that fits the header pill', () => {
    const start = Date.UTC(2027, 0, 1);
    for (let i = 0; i < 365; i += 1) {
      const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      const season = seasonOn(day, FAMILY);
      expect(HOUSE_SEASONS).toContain(season.name);
      expect(SEASON_MARKS).toContain(season.mark);
      expect(season.words.length, day).toBeLessThanOrEqual(32);
    }
  });
});

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../server/db.ts';
import { allMigrations } from '../server/modules/index.ts';
import { calendar } from '../server/modules/calendar/index.ts';
import { houseSeason } from '../server/app.ts';
import type { BurrowModule } from '../server/module.ts';

describe('the season reaches the house', () => {
  test('the calendar answers the season on the everyday look, and BURROW_SEASON_DAY previews another day', () => {
    const dir = mkdtempSync(join(tmpdir(), 'burrow-seasons-'));
    const db = openDb(join(dir, 'b.sqlite'), allMigrations());
    const saved = process.env.BURROW_SEASON_DAY;
    try {
      process.env.BURROW_SEASON_DAY = '2026-10-31';
      expect(houseSeason(db, { userId: null, family: true, today: new Date() }, [calendar]))
        .toEqual({ name: 'halloween', theme: 'base', words: '¡Feliz Halloween!', mark: 'pumpkin' });
      process.env.BURROW_SEASON_DAY = 'tomorrow';
      expect(houseSeason(db, { userId: null, family: true, today: new Date('2027-01-20T15:00:00Z') }, [calendar]).name).toBe('verano');
    } finally {
      if (saved === undefined) delete process.env.BURROW_SEASON_DAY; else process.env.BURROW_SEASON_DAY = saved;
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a greeting that is markup, too long or a mark that is not a word is dropped, never served', () => {
    const one = (words: string, mark: string) => ({ id: 'x', season: () => ({ name: 'verano', look: 'base', words, mark }) }) as unknown as BurrowModule;
    const ask = (m: BurrowModule) => houseSeason({} as never, { userId: null, family: true, today: new Date() }, [m]);
    expect(ask(one('<b>hola</b>', 'sun'))).toEqual({ name: 'verano', theme: 'base', mark: 'sun' });
    expect(ask(one('x'.repeat(61), 'Sun Mark'))).toEqual({ name: 'verano', theme: 'base' });
  });
});

test('a birthday carries the colour of the first person whose birthday it is', () => {
  const day = seasonOn('2026-05-01', [
    { name: 'Ana Pérez', birthday: '2015-05-01', color: 'oak' },
    { name: 'Beto', birthday: '2012-05-01', color: 'sage' },
    { name: 'Caro', birthday: '2010-06-01', color: 'lemon' },
  ]);
  expect(day).toEqual({ name: 'cumple', words: '¡Feliz cumple, Ana y Beto!', mark: 'cake', color: 'oak' });
  expect(seasonOn('2026-05-01', [{ name: 'Ana', birthday: '2015-05-01' }]).color).toBeUndefined();
  expect(seasonOn('2026-07-15', [{ name: 'Ana', birthday: '2015-05-01', color: 'oak' }]).color).toBeUndefined();
});
