import { LOCALE, capitalise } from '../../../../shared/locale.ts';
/**
 * The house's clock for the wall (ISC-27) and its "lost the house" line (ISC-92).
 * The wall reads the time in the house's zone whatever zone the device is in:
 * a Pi set up elsewhere, or a laptop on the road, still shows the house's own clock.
 */

let configuredHouseTz: string | null = null;

export function houseTimeZone(): string {
  if (configuredHouseTz) return configuredHouseTz;
  const envTz = typeof process !== 'undefined' ? process.env?.BURROW_TZ?.trim() : undefined;
  if (envTz) return envTz;
  const docTz =
    typeof document !== 'undefined'
      ? document.documentElement?.getAttribute?.('data-tz')?.trim()
      : undefined;
  if (docTz) return docTz;
  const localTz =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
  return localTz && localTz !== 'UTC' && localTz !== 'Etc/UTC' ? localTz : 'America/Chicago';
}

export let HOUSE_TZ = houseTimeZone();

export function setHouseTimeZone(tz: string | null | undefined): string {
  const trimmed = typeof tz === 'string' ? tz.trim() : '';
  if (trimmed) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
      configuredHouseTz = trimmed;
    } catch {
      // ignore invalid IANA zone
    }
  } else if (tz === null) {
    configuredHouseTz = null;
  }
  HOUSE_TZ = houseTimeZone();
  return HOUSE_TZ;
}

/** How often the header reads the clock: well inside the 60-second promise. */
export const CLOCK_TICK_MS = 15_000;

/** No answer from the Burrow for this long, and the board says so in words. */
export const LOST_AFTER_MS = 5 * 60_000;

const timeFormatters = new Map<string, Intl.DateTimeFormat>();
const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const dayFormatters = new Map<string, Intl.DateTimeFormat>();

function getTimeFormatter(zone: string): Intl.DateTimeFormat {
  let fmt = timeFormatters.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(LOCALE, { timeZone: zone, hourCycle: 'h23', hour: 'numeric', minute: '2-digit' });
    timeFormatters.set(zone, fmt);
  }
  return fmt;
}

function getDateFormatter(zone: string): Intl.DateTimeFormat {
  let fmt = dateFormatters.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(LOCALE, { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' });
    dateFormatters.set(zone, fmt);
  }
  return fmt;
}

function getDayFormatter(zone: string): Intl.DateTimeFormat {
  let fmt = dayFormatters.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
    dayFormatters.set(zone, fmt);
  }
  return fmt;
}

/** The house day the header's date names, as YYYY-MM-DD: the form of the calendar block's `date`. */
export function houseDay(now: Date): string {
  const zone = houseTimeZone();
  HOUSE_TZ = zone;
  const parts = getDayFormatter(zone).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** `half` is empty on the 24-hour clock the house reads (2026-12-16); it stays for a 12-hour house. */
export type HouseClock = { time: string; half: '' | 'AM' | 'PM'; date: string };

/** The clock as one string: "18:05", or "6:05 PM" on a 12-hour house. */
export const clockWords = (clock: { time: string; half: string }): string => (clock.half ? `${clock.time} ${clock.half}` : clock.time);

export function houseClock(now: Date): HouseClock {
  const zone = houseTimeZone();
  HOUSE_TZ = zone;
  const parts = getTimeFormatter(zone).formatToParts(now);
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '';
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '';
  // es-AR writes "miércoles, 16 de diciembre"; the wall reads "Miércoles 16 de diciembre".
  return { time: `${hour}:${minute}`, half: '', date: capitalise(getDateFormatter(zone).format(now).replace(',', '')) };
}

/**
 * "Lost the house · last heard 2:00 PM" once nothing has answered for five
 * minutes, else null. `heardAt` is null while the house has never answered:
 * the five minutes then count from `openedAt`, when the wall opened, and the
 * line names no time, because no answer ever came (ISC-179).
 */
export function houseLostLine(heardAt: number | null, openedAt: number, now: number): string | null {
  if (now - (heardAt ?? openedAt) < LOST_AFTER_MS) return null;
  if (heardAt === null) return 'La casa nunca respondió';
  const { time, half } = houseClock(new Date(heardAt));
  return `Sin conexión con la casa · última vez a las ${clockWords({ time, half })}`;
}
