import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CalendarCountdown, CalendarFeed } from '../client/src/api.ts';
import { workPillWanted } from '../client/src/screens/CalendarToday.tsx';
import { DAY_COUNTDOWNS, DayCountdowns } from '../client/src/wall/views/WallDay.tsx';

const feed = (id: 'family' | 'work', state: CalendarFeed['state'], last_synced_at: string | null): CalendarFeed => ({
  id, label: id === 'family' ? 'Familia' : 'Trabajo', person: null, state, account_email: null, last_synced_at, last_error: null, stale: false,
});

describe('THE DAY · Today', () => {
  test('a work calendar never set up says nothing; one that was read, or is set up, keeps its line', () => {
    expect(workPillWanted([feed('family', 'connected', '2026-12-18T10:00:00Z')])).toBe(false);
    expect(workPillWanted([feed('family', 'connected', '2026-12-18T10:00:00Z'), feed('work', 'not_connected', null)])).toBe(false);
    expect(workPillWanted([feed('work', 'not_connected', '2026-12-17T10:00:00Z')])).toBe(true);
    expect(workPillWanted([feed('work', 'connected', '2026-12-18T10:00:00Z')])).toBe(true);
    expect(workPillWanted([feed('work', 'paused', null)])).toBe(true);
  });

  test('"Falta poco" lists the nearest coming countdowns, and nothing when none is coming', () => {
    const now = new Date('2026-12-18T18:00:00-03:00');
    const list: CalendarCountdown[] = [
      { id: 'a', label: 'Navidad', date: '2026-12-25', words: '7 días' },
      { id: 'b', label: 'Cumpleaños de Papá', date: '2026-12-31', words: '13 días' },
      { id: 'c', label: 'Año nuevo', date: '2027-01-01', words: '14 días' },
      { id: 'd', label: 'Reyes', date: '2027-01-06', words: '19 días' },
      { id: 'old', label: 'Ayer', date: '2026-12-17', words: 'ayer' },
    ] as CalendarCountdown[];
    const html = renderToStaticMarkup(createElement(DayCountdowns, { countdowns: list, now }));
    expect(html).toContain('Falta poco');
    expect(html).toContain('Navidad');
    expect(html).toContain('13 días');
    expect(html.match(/data-countdown=/g)?.length).toBe(DAY_COUNTDOWNS);
    expect(html).not.toContain('Ayer');
    expect(renderToStaticMarkup(createElement(DayCountdowns, { countdowns: [], now }))).toBe('');
  });
});
