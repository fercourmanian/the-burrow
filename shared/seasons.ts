/**
 * The house's seasons (2026-12-17): which colours the house wears on a given
 * house day, and the words its wall header shows. Pure: a day key and the
 * family's birthdays in, one answer out, so the server and the tests agree.
 *
 * Priority: a family birthday, then a holiday, then the time of year.
 * Holidays: Navidad 8/12 to 6/1, Pascuas from Palm Sunday to Easter Sunday,
 * Halloween 25 to 31/10, and the three Argentine national days (19 to 25/5,
 * 18 to 20/6, 7 to 9/7). Times of year: Verano 7/1 to 15/2, Vuelta al cole
 * 16/2 to 15/3, Otoño 16/3 to 20/6, Invierno 21/6 to 20/9, Primavera 21/9 to
 * 7/12. Every day of the year is in exactly one time of year.
 *
 * Every season keeps the everyday look (`data-theme="base"`) and changes only
 * the four fills and the ground's tint (`[data-season]` in client/src/seasons.css).
 */

export const HOUSE_SEASONS = [
  'cumple', 'navidad', 'pascuas', 'halloween', 'patrias',
  'verano', 'cole', 'otono', 'invierno', 'primavera',
] as const;
export type HouseSeasonName = (typeof HOUSE_SEASONS)[number];

/** The header's little pictures, one per season (client/src/wall/home/SeasonMark.tsx). */
export const SEASON_MARKS = ['cake', 'tree', 'egg', 'pumpkin', 'sun-may', 'sun', 'pencil', 'leaf', 'snow', 'flower'] as const;
export type SeasonMark = (typeof SEASON_MARKS)[number];

/** `color`: on a birthday, the colour of the first person whose birthday it is (shared/person-colors.ts). */
export type HouseSeasonDay = { name: HouseSeasonName; words: string; mark: SeasonMark; color?: string };

/** A family member's first name and birthday (YYYY-MM-DD, any year). */
export type Birthday = { name: string; birthday: string; color?: string };

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(day: string): { y: number; m: number; d: number } {
  const hit = DAY.exec(day);
  if (!hit) throw new Error(`not a day key: ${day}`);
  return { y: Number(hit[1]), m: Number(hit[2]), d: Number(hit[3]) };
}

/** Month and day as one comparable number: 25 December is 1225. */
const md = (m: number, d: number) => m * 100 + d;

const inRange = (at: number, from: number, to: number) => at >= from && at <= to;

/** Easter Sunday of a Gregorian year (the anonymous Gregorian computus). */
export function easterSunday(year: number): { m: number; d: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { m: month, d: day };
}

function utc(y: number, m: number, d: number): number {
  return Date.UTC(y, m - 1, d);
}

const DAY_MS = 86_400_000;

/** Whole days from one calendar day to another (both in the same year or not). */
function daysBetween(from: { y: number; m: number; d: number }, to: { y: number; m: number; d: number }): number {
  return Math.round((utc(to.y, to.m, to.d) - utc(from.y, from.m, from.d)) / DAY_MS);
}

/** "Fran", "Fran y Joaco", "Fran, Joaco y Mamá". */
function names(list: string[]): string {
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} y ${list[list.length - 1]}`;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name.trim();
}

function birthdaysOn(day: { m: number; d: number }, people: readonly Birthday[]): Birthday[] {
  const leapDayOffYear = (m: number, d: number) => m === 2 && d === 29;
  return people
    .filter(({ birthday }) => DAY.test(birthday))
    .filter(({ birthday }) => {
      const { m, d } = parts(birthday);
      if (m === day.m && d === day.d) return true;
      // Born on 29 February: the 28th in a year without one.
      return leapDayOffYear(m, d) && day.m === 2 && day.d === 28;
    })
    .map((person) => ({ ...person, name: firstName(person.name) }));
}

function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function holiday(at: { y: number; m: number; d: number }): HouseSeasonDay | null {
  const now = md(at.m, at.d);
  // Navidad: 8 December to 6 January.
  if (now >= 1208 || now <= 106) {
    if (now === 1225) return { name: 'navidad', words: '¡Feliz Navidad!', mark: 'tree' };
    if (now === 1224) return { name: 'navidad', words: '¡Mañana es Navidad!', mark: 'tree' };
    if (now >= 1208 && now < 1224) {
      const left = daysBetween(at, { y: at.y, m: 12, d: 25 });
      return { name: 'navidad', words: `Faltan ${left} días para Navidad`, mark: 'tree' };
    }
    if (now === 101) return { name: 'navidad', words: '¡Feliz año nuevo!', mark: 'tree' };
    if (now === 106) return { name: 'navidad', words: '¡Llegaron los Reyes!', mark: 'tree' };
    return { name: 'navidad', words: '¡Felices fiestas!', mark: 'tree' };
  }
  // Pascuas: Palm Sunday (a week before Easter) to Easter Sunday.
  const easter = easterSunday(at.y);
  const toEaster = daysBetween(at, { y: at.y, ...easter });
  if (toEaster >= 0 && toEaster <= 7) {
    if (toEaster === 0) return { name: 'pascuas', words: '¡Felices Pascuas!', mark: 'egg' };
    if (toEaster === 7) return { name: 'pascuas', words: 'Domingo de Ramos', mark: 'egg' };
    return { name: 'pascuas', words: 'Semana Santa', mark: 'egg' };
  }
  // Halloween: 25 to 31 October.
  if (inRange(now, 1025, 1031)) {
    return { name: 'halloween', words: now === 1031 ? '¡Feliz Halloween!' : 'Se viene Halloween', mark: 'pumpkin' };
  }
  // The national days, in the flag's colours.
  if (inRange(now, 519, 525)) {
    return { name: 'patrias', words: now === 525 ? '¡Feliz 25 de Mayo!' : 'Se viene el 25 de Mayo', mark: 'sun-may' };
  }
  if (inRange(now, 618, 620)) {
    return { name: 'patrias', words: now === 620 ? '¡Feliz Día de la Bandera!' : 'Se viene el Día de la Bandera', mark: 'sun-may' };
  }
  if (inRange(now, 707, 709)) {
    return { name: 'patrias', words: now === 709 ? '¡Feliz Día de la Independencia!' : 'Se viene el 9 de Julio', mark: 'sun-may' };
  }
  return null;
}

function timeOfYear(at: { m: number; d: number }): HouseSeasonDay {
  const now = md(at.m, at.d);
  if (inRange(now, 107, 215)) return { name: 'verano', words: '¡Llegó el verano!', mark: 'sun' };
  if (inRange(now, 216, 315)) return { name: 'cole', words: '¡Vuelta al cole!', mark: 'pencil' };
  if (inRange(now, 316, 620)) return { name: 'otono', words: 'Llegó el otoño', mark: 'leaf' };
  if (inRange(now, 621, 920)) return { name: 'invierno', words: 'Llegó el invierno', mark: 'snow' };
  if (inRange(now, 921, 1207)) return { name: 'primavera', words: '¡Llegó la primavera!', mark: 'flower' };
  // 8 December to 6 January is Navidad's, which always answers first; the
  // summer it sits in is the nearest time of year.
  return { name: 'verano', words: '¡Llegó el verano!', mark: 'sun' };
}

/** The season of one house day: a birthday first, then a holiday, then the time of year. */
export function seasonOn(day: string, people: readonly Birthday[] = []): HouseSeasonDay {
  const at = parts(day);
  const born = birthdaysOn(at, people.filter(({ birthday }) => {
    // 29 February birthdays count on the 28th only when the year has no 29th.
    const p = DAY.exec(birthday);
    return !(p && p[2] === '02' && p[3] === '29' && at.m === 2 && at.d === 28 && isLeap(at.y));
  }));
  if (born.length) {
    const color = born[0]!.color;
    return { name: 'cumple', words: `¡Feliz cumple, ${names(born.map((person) => person.name))}!`, mark: 'cake', ...(color ? { color } : {}) };
  }
  return holiday(at) ?? timeOfYear(at);
}
