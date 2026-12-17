/**
 * The family calendar from an Apple (iCloud) public link, read-only
 * (2026-12-17). `BURROW_CAL_FAMILY_ICS_URL` holds the link the iPhone shares
 * ("Calendario público"): `webcal://…` or `https://…`. It is a secret in all
 * but name (anyone holding it reads the calendar), so it lives in the
 * environment like every other calendar credential and never reaches the
 * repository, the export or a log line.
 *
 * One sync reads the whole file and turns it into the same rows a Google sync
 * writes, for the same window (`sync.ts`): repeating events are expanded with
 * ical.js (RRULE, EXDATE and moved or cancelled single occurrences), times
 * keep the zone the file names, and an all-day event keeps its dates with an
 * exclusive end, exactly as the mirror stores Google's.
 */

import ICAL from 'ical.js';
import { getPublishedCalendar } from './google.ts';
import { shiftDay } from './time.ts';
import type { CalendarFeedId } from './types.ts';
import type { EventRow, SyncWindow } from './sync.ts';

/** Apple refreshes a published calendar slowly; asking more often than this only costs the Pi. */
export const ICS_POLL_MS = 15 * 60 * 1000;
/** How long one read of the link may take. */
export const ICS_TIMEOUT_MS = 20_000;
/** A calendar file larger than this is refused rather than parsed on a Raspberry Pi. */
export const ICS_MAX_BYTES = 8 * 1024 * 1024;
/** No single repeating event may produce more occurrences than this in one window. */
const MAX_OCCURRENCES = 1000;
const UNTITLED = '(sin título)';

export class IcsError extends Error {
  /** `auth`: the link is gone or private now (404/401/403), retrying will not help. */
  constructor(message: string, readonly kind: 'auth' | 'retry' | 'other') {
    super(message);
  }
}

/** `webcal://` is just `https://` with a different name; anything else but https is refused. */
export function icsHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  const url = new URL(trimmed.replace(/^webcals?:\/\//i, 'https://'));
  if (url.protocol !== 'https:') throw new IcsError('the calendar link must be webcal:// or https://', 'other');
  return url.toString();
}

/** Read the file behind the link. Messages never repeat the link: it is the secret. */
export async function fetchIcs(raw: string, timeoutMs = ICS_TIMEOUT_MS): Promise<string> {
  const url = icsHttpUrl(raw);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await getPublishedCalendar(url, abort.signal);
    if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410) {
      throw new IcsError(`the Apple calendar link answered ${res.status}: it is no longer public`, 'auth');
    }
    if (!res.ok) throw new IcsError(`the Apple calendar answered ${res.status}`, 'retry');
    const text = await res.text();
    if (text.length > ICS_MAX_BYTES) throw new IcsError('the Apple calendar file is too large', 'other');
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new IcsError('the Apple calendar link did not answer with a calendar', 'retry');
    return text;
  } catch (error) {
    if (error instanceof IcsError) throw error;
    throw new IcsError(abort.signal.aborted ? 'the Apple calendar took too long to answer' : 'the Apple calendar could not be reached', 'retry');
  } finally {
    clearTimeout(timer);
  }
}

type Span = { allDay: true; startDate: string; endDate: string } | { allDay: false; startAt: number; endAt: number };

function dayKey(time: ICAL.Time): string {
  return `${String(time.year).padStart(4, '0')}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`;
}

/** One occurrence's start and end as the mirror stores them. */
function spanOf(start: ICAL.Time, end: ICAL.Time | null): Span {
  if (start.isDate) {
    const startDate = dayKey(start);
    const given = end && end.isDate ? dayKey(end) : null;
    return { allDay: true, startDate, endDate: given && given > startDate ? given : shiftDay(startDate, 1) };
  }
  const startAt = start.toJSDate().getTime();
  const endAt = end ? Math.max(startAt, end.toJSDate().getTime()) : startAt;
  return { allDay: false, startAt, endAt };
}

/** Whether an occurrence touches the window (from 00:00 of its first day to the end of its last). */
function inWindow(span: Span, window: SyncWindow): boolean {
  if (span.allDay) return span.endDate > window.fromDay && span.startDate <= window.toDay;
  const min = Date.parse(window.timeMin);
  const max = Date.parse(window.timeMax);
  return span.endAt >= min && span.startAt < max;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function rowFor(feed: CalendarFeedId, id: string, event: ICAL.Event, span: Span, updated: string): EventRow {
  const base = { id: `${feed}:${id}`, feed_id: feed, title: text(event.summary) ?? UNTITLED, location: text(event.location), updated_at: updated };
  return span.allDay
    ? { ...base, all_day: 1, start_at: null, end_at: null, start_date: span.startDate, end_date: span.endDate }
    : { ...base, all_day: 0, start_at: span.startAt, end_at: span.endAt, start_date: null, end_date: null };
}

function cancelled(component: ICAL.Component): boolean {
  return String(component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED';
}

function updatedOf(component: ICAL.Component): string {
  const stamp = component.getFirstPropertyValue('last-modified') ?? component.getFirstPropertyValue('dtstamp');
  if (stamp instanceof ICAL.Time) return stamp.toJSDate().toISOString();
  return new Date(0).toISOString();
}

/**
 * Every event of the file that touches the window, as mirror rows. A repeating
 * event's occurrence is `${uid}@${start}`, so a moved occurrence keeps its row
 * id and a removed one is simply absent next time.
 */
export function icsRows(feed: CalendarFeedId, ics: string, window: SyncWindow): EventRow[] {
  let root: ICAL.Component;
  try {
    root = new ICAL.Component(ICAL.parse(ics));
  } catch {
    throw new IcsError('the Apple calendar file could not be read', 'other');
  }
  // Zones the file defines itself, so TZID=America/Argentina/Buenos_Aires means what Apple meant.
  for (const zone of root.getAllSubcomponents('vtimezone')) {
    try { ICAL.TimezoneService.register(zone); } catch { /* an unreadable zone falls back to UTC offsets in the times */ }
  }

  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Component[] = [];
  const singles: ICAL.Component[] = [];
  for (const vevent of root.getAllSubcomponents('vevent')) {
    const uid = text(vevent.getFirstPropertyValue('uid'));
    if (!uid) continue;
    if (vevent.hasProperty('recurrence-id')) exceptions.push(vevent);
    else if (vevent.hasProperty('rrule') || vevent.hasProperty('rdate')) masters.set(uid, new ICAL.Event(vevent));
    else singles.push(vevent);
  }
  // A moved or retitled occurrence belongs to its series; one whose series is not in the file stands alone.
  for (const exception of exceptions) {
    const master = masters.get(String(exception.getFirstPropertyValue('uid')));
    if (master) master.relateException(exception);
    else singles.push(exception);
  }

  const rows = new Map<string, EventRow>();
  for (const vevent of singles) {
    if (cancelled(vevent)) continue;
    const event = new ICAL.Event(vevent);
    if (!event.startDate) continue;
    const span = spanOf(event.startDate, event.endDate ?? null);
    if (!inWindow(span, window)) continue;
    const recurrence = vevent.getFirstPropertyValue('recurrence-id');
    const id = recurrence instanceof ICAL.Time ? `${event.uid}@${recurrence.toString()}` : event.uid;
    rows.set(id, rowFor(feed, id, event, span, updatedOf(vevent)));
  }

  const lastDay = ICAL.Time.fromDateString(shiftDay(window.toDay, 1));
  for (const [uid, master] of masters) {
    if (cancelled(master.component) || !master.startDate) continue;
    const iterator = master.iterator();
    let count = 0;
    for (let next = iterator.next(); next; next = iterator.next()) {
      if (++count > MAX_OCCURRENCES) break;
      if (next.compare(lastDay) >= 0 && next.toJSDate().getTime() >= Date.parse(window.timeMax)) break;
      const details = master.getOccurrenceDetails(next);
      if (cancelled(details.item.component)) continue;
      const span = spanOf(details.startDate, details.endDate ?? null);
      if (!inWindow(span, window)) continue;
      const id = `${uid}@${details.recurrenceId.toString()}`;
      rows.set(id, rowFor(feed, id, details.item, span, updatedOf(details.item.component)));
    }
  }
  return [...rows.values()];
}
