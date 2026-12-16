/**
 * The house's language and clock (2026-12-16): Spanish (Argentina), 24-hour.
 *
 * Every date or time a person READS is formatted with these. Formatters that
 * the code PARSES (formatToParts for numbers, the 'en-CA' YYYY-MM-DD day key,
 * time-zone checks, case folding) keep their fixed English locale on purpose:
 * their output is data, not words, and changing them would change logic.
 */
export const LOCALE = 'es-AR';

/** 24-hour clock options, to spread into any reading formatter. */
export const CLOCK_24 = { hourCycle: 'h23' } as const;

/** "18:05", "07:30": the clock the house reads (es-AR always writes two hour digits). */
export function clockText(at: Date, timeZone?: string): string {
  return at.toLocaleTimeString(LOCALE, { ...CLOCK_24, hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) });
}

/** Spanish writes weekdays and months in lower case; a line that starts with one capitalises it. */
export function capitalise(text: string): string {
  return text ? text.charAt(0).toLocaleUpperCase(LOCALE) + text.slice(1) : text;
}

const UNIDADES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece',
  'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés',
  'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];

/**
 * A count in words, as a newspaper sets it: "ocho", "veintiuno", "treinta y dos". Past 99 it is the number.
 * Before a masculine noun ("años") pass `beforeNoun`, so "uno" reads "un" and "veintiuno" reads "veintiún".
 */
export function numberWords(value: number, beforeNoun = false): string {
  if (!Number.isInteger(value) || value < 0 || value > 99) return String(value);
  let words = value < 30 ? UNIDADES[value]! : `${DECENAS[Math.floor(value / 10)]}${value % 10 ? ` y ${UNIDADES[value % 10]}` : ''}`;
  if (beforeNoun) words = words.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  return words;
}

/** "este año", "el año pasado", "hace ocho años": how long ago a year was. */
export function yearsAgoWords(years: number): string {
  if (years <= 0) return 'este año';
  if (years === 1) return 'el año pasado';
  return `hace ${numberWords(years, true)} años`;
}
