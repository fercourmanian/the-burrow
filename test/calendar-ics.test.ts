import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, type DB } from '../server/db.ts';
import { allMigrations } from '../server/modules/index.ts';
import { resetCalendarFetch, setCalendarFetch } from '../server/modules/calendar/google.ts';
import { feedConfig, feedRow, liveFeeds, seedFeeds } from '../server/modules/calendar/feeds.ts';
import { icsHttpUrl, icsRows, ICS_POLL_MS } from '../server/modules/calendar/ics.ts';
import { dormantReason, dueFeeds, syncWindow, tick } from '../server/modules/calendar/sync.ts';
import { hasGoogleCalendarCredentials, isStandaloneCalendar } from '../server/modules/calendar/write/add.ts';
import { isCalendarDemo } from '../server/demo/index.ts';
import { seedUsers } from '../server/seed.ts';

/** Thursday 17 December 2026, 12:00 in Buenos Aires. */
const NOW = Date.parse('2026-12-17T15:00:00Z');
const LINK = 'webcal://p00-caldav.icloud.com/published/2/TEST-ONLY-LINK';
const ENV = ['BURROW_CAL_FAMILY_ICS_URL', 'BURROW_CAL_FAMILY_REFRESH_TOKEN', 'BURROW_CAL_FAMILY_CALENDAR_ID', 'BURROW_CAL_CLIENT_ID', 'BURROW_CAL_CLIENT_SECRET', 'BURROW_TZ'] as const;

/** What an iPhone's published calendar looks like: its own zone, a weekly class with a holiday off and one moved, a trip, a birthday. */
const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Apple Inc.//iPhone OS 18.0//EN',
  'X-WR-CALNAME:Familia',
  'BEGIN:VTIMEZONE',
  'TZID:America/Argentina/Buenos_Aires',
  'BEGIN:STANDARD',
  'DTSTART:19700101T000000',
  'TZOFFSETFROM:-0300',
  'TZOFFSETTO:-0300',
  'END:STANDARD',
  'END:VTIMEZONE',
  // Fútbol de Joaco, every Tuesday and Thursday 17:00 to 18:15, but not on 24 December.
  'BEGIN:VEVENT',
  'UID:futbol-1',
  'DTSTAMP:20261201T120000Z',
  'SUMMARY:Fútbol de Joaco',
  'LOCATION:Club',
  'DTSTART;TZID=America/Argentina/Buenos_Aires:20261201T170000',
  'DTEND;TZID=America/Argentina/Buenos_Aires:20261201T181500',
  'RRULE:FREQ=WEEKLY;BYDAY=TU,TH',
  'EXDATE;TZID=America/Argentina/Buenos_Aires:20261224T170000',
  'END:VEVENT',
  // ...and on Thursday 31 December it moved an hour earlier.
  'BEGIN:VEVENT',
  'UID:futbol-1',
  'DTSTAMP:20261210T120000Z',
  'RECURRENCE-ID;TZID=America/Argentina/Buenos_Aires:20261231T170000',
  'SUMMARY:Fútbol de Joaco (temprano)',
  'DTSTART;TZID=America/Argentina/Buenos_Aires:20261231T160000',
  'DTEND;TZID=America/Argentina/Buenos_Aires:20261231T171500',
  'END:VEVENT',
  // A three-day trip, all day: the end is exclusive.
  'BEGIN:VEVENT',
  'UID:viaje-1',
  'DTSTAMP:20261201T120000Z',
  'SUMMARY:Viaje a la costa',
  'DTSTART;VALUE=DATE:20261226',
  'DTEND;VALUE=DATE:20261229',
  'END:VEVENT',
  // A birthday every year, all day.
  'BEGIN:VEVENT',
  'UID:cumple-papa',
  'DTSTAMP:20201201T120000Z',
  'SUMMARY:Cumple de Papá',
  'DTSTART;VALUE=DATE:19801231',
  'DTEND;VALUE=DATE:19810101',
  'RRULE:FREQ=YEARLY',
  'END:VEVENT',
  // A cancelled event and one long gone never show.
  'BEGIN:VEVENT',
  'UID:cancelado-1',
  'DTSTAMP:20261201T120000Z',
  'STATUS:CANCELLED',
  'SUMMARY:Dentista',
  'DTSTART:20261218T130000Z',
  'DTEND:20261218T140000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:viejo-1',
  'DTSTAMP:20251201T120000Z',
  'SUMMARY:Algo del año pasado',
  'DTSTART:20250601T130000Z',
  'DTEND:20250601T140000Z',
  'END:VEVENT',
  'END:VCALENDAR',
  '',
].join('\r\n');

let dir: string;
let db: DB;
const saved = new Map<string, string | undefined>();

beforeEach(() => {
  for (const name of ENV) { saved.set(name, process.env[name]); delete process.env[name]; }
  process.env.BURROW_TZ = 'America/Argentina/Buenos_Aires';
  dir = mkdtempSync(join(tmpdir(), 'burrow-ics-'));
  db = openDb(join(dir, 'burrow.sqlite'), allMigrations());
  seedUsers(db);
  seedFeeds(db, NOW);
});

afterEach(() => {
  resetCalendarFetch();
  db.close();
  rmSync(dir, { recursive: true, force: true });
  for (const name of ENV) { const value = saved.get(name); if (value === undefined) delete process.env[name]; else process.env[name] = value; }
});

function rows() {
  return icsRows('family', ICS, syncWindow(NOW, 'America/Argentina/Buenos_Aires'));
}

describe('reading an Apple calendar file', () => {
  test('webcal:// is https://, and nothing but https is accepted', () => {
    expect(icsHttpUrl(LINK)).toBe('https://p00-caldav.icloud.com/published/2/TEST-ONLY-LINK');
    expect(icsHttpUrl(' https://example.org/a.ics ')).toBe('https://example.org/a.ics');
    expect(() => icsHttpUrl('http://example.org/a.ics')).toThrow('webcal:// or https://');
  });

  test('a repeating class is every Tuesday and Thursday in the window, less the day off, with the moved one moved', () => {
    const classes = rows().filter((row) => row.title.startsWith('Fútbol')).sort((a, b) => a.start_at! - b.start_at!);
    const days = classes.map((row) => new Date(row.start_at!).toISOString());
    // Thirty days back from 17 December reaches 1 December; sixty forward reaches 15 February.
    expect(days[0]).toBe('2026-12-01T20:00:00.000Z');
    expect(days).toContain('2026-12-17T20:00:00.000Z');
    expect(days).not.toContain('2026-12-24T20:00:00.000Z');
    expect(days).toContain('2026-12-31T19:00:00.000Z');
    expect(days).not.toContain('2026-12-31T20:00:00.000Z');
    const moved = classes.find((row) => row.start_at === Date.parse('2026-12-31T19:00:00Z'))!;
    expect(moved.title).toBe('Fútbol de Joaco (temprano)');
    expect(moved.end_at! - moved.start_at!).toBe(75 * 60 * 1000);
    expect(classes.every((row) => row.all_day === 0 && row.location !== undefined)).toBe(true);
    expect(classes[0]!.location).toBe('Club');
    // One row per occurrence, each with its own id that a moved occurrence keeps.
    expect(new Set(classes.map((row) => row.id)).size).toBe(classes.length);
    expect(moved.id).toBe('family:futbol-1@2026-12-31T17:00:00');
    expect(days[days.length - 1]! < '2027-02-16').toBe(true);
  });

  test('all-day events keep their dates, the end exclusive, and a yearly birthday comes once', () => {
    const trip = rows().find((row) => row.title === 'Viaje a la costa')!;
    expect(trip).toMatchObject({ all_day: 1, start_date: '2026-12-26', end_date: '2026-12-29', start_at: null, end_at: null });
    const birthdays = rows().filter((row) => row.title === 'Cumple de Papá');
    expect(birthdays.map((row) => [row.start_date, row.end_date])).toEqual([['2026-12-31', '2027-01-01']]);
  });

  test('a cancelled event and one outside the window are left out', () => {
    const titles = rows().map((row) => row.title);
    expect(titles).not.toContain('Dentista');
    expect(titles).not.toContain('Algo del año pasado');
  });

  test('a file that is not a calendar is an error, not an empty calendar', () => {
    expect(() => icsRows('family', 'not a calendar', syncWindow(NOW))).toThrow('could not be read');
  });
});

describe('the family feed from an Apple link', () => {
  test('the link alone configures the family feed, needs no Google client, and turns the demo calendar and wall adds off', () => {
    expect(feedConfig('family').configured).toBe(false);
    expect(dormantReason()).not.toBeNull();
    process.env.BURROW_CAL_FAMILY_ICS_URL = LINK;
    expect(feedConfig('family')).toMatchObject({ configured: true, icsUrl: LINK, client: null });
    expect(liveFeeds().map(({ id }) => id)).toEqual(['family']);
    expect(dormantReason()).toBeNull();
    expect(hasGoogleCalendarCredentials(db)).toBe(true);
    expect(isStandaloneCalendar(db)).toBe(false);
    expect(isCalendarDemo(db)).toBe(false);
  });

  test('with the link already set when the house starts, the feed is not refused for want of a Google client', async () => {
    process.env.BURROW_CAL_FAMILY_ICS_URL = LINK;
    const fresh = openDb(join(dir, 'fresh.sqlite'), allMigrations());
    try {
      seedUsers(fresh);
      seedFeeds(fresh, NOW);
      expect(feedRow(fresh, 'family')).toMatchObject({ state: 'not_connected', last_error: null });
      setCalendarFetch(async () => new Response(ICS, { status: 200 }));
      const [family] = await tick(fresh, NOW);
      expect(family).toMatchObject({ feed: 'family', result: 'synced' });
    } finally {
      fresh.close();
    }
  });

  test('Google wins when both are set: it is the calendar the wall can write to', () => {
    process.env.BURROW_CAL_FAMILY_ICS_URL = LINK;
    process.env.BURROW_CAL_FAMILY_REFRESH_TOKEN = 'refresh';
    process.env.BURROW_CAL_FAMILY_CALENDAR_ID = 'family@group.calendar.google.com';
    expect(feedConfig('family').icsUrl).toBeNull();
  });

  test('a tick reads the link, fills the mirror, and waits fifteen minutes before reading it again', async () => {
    process.env.BURROW_CAL_FAMILY_ICS_URL = LINK;
    const asked: string[] = [];
    setCalendarFetch(async (input) => {
      asked.push(String(input));
      return new Response(ICS, { status: 200, headers: { 'content-type': 'text/calendar' } });
    });
    const [family] = await tick(db, NOW);
    expect(family).toMatchObject({ feed: 'family', result: 'synced' });
    expect(asked).toEqual(['https://p00-caldav.icloud.com/published/2/TEST-ONLY-LINK']);
    const count = db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM calendar_events WHERE feed_id = 'family'").get()!.n;
    expect(count).toBe(family!.events!);
    expect(feedRow(db, 'family')).toMatchObject({ state: 'connected', last_error: null, next_attempt_at: NOW + ICS_POLL_MS });
    expect(dueFeeds(db, NOW + ICS_POLL_MS - 1)).toEqual([]);
    expect(dueFeeds(db, NOW + ICS_POLL_MS)).toEqual(['family']);
  });

  test('a link that is no longer public stops the feed; a server hiccup retries and keeps what the mirror had', async () => {
    process.env.BURROW_CAL_FAMILY_ICS_URL = LINK;
    setCalendarFetch(async () => new Response(ICS, { status: 200 }));
    await tick(db, NOW);
    const before = db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM calendar_events WHERE feed_id = 'family'").get()!.n;

    setCalendarFetch(async () => new Response('busy', { status: 503 }));
    const [retry] = await tick(db, NOW + ICS_POLL_MS);
    expect(retry).toMatchObject({ result: 'retrying' });
    expect(db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM calendar_events WHERE feed_id = 'family'").get()!.n).toBe(before);

    setCalendarFetch(async () => new Response('gone', { status: 404 }));
    const [gone] = await tick(db, NOW + 3 * ICS_POLL_MS);
    expect(gone).toMatchObject({ result: 'disconnected' });
    expect(feedRow(db, 'family')!.last_error).toContain('no longer public');
    // The secret link is never repeated in what the house can read.
    expect(JSON.stringify(feedRow(db, 'family'))).not.toContain('TEST-ONLY-LINK');
  });
});
