/**
 * Each person's colour (Salvia y roble, 2026-12-17): the four door colours of
 * the kitchen, one per person, as a family calendar paints them. Stored on
 * `users.color` (core 013), set from the family file; a person with none takes
 * the next colour in family order, so everyone always has one.
 */
export const PERSON_COLORS = ['charcoal', 'oak', 'sage', 'lemon'] as const;
export type PersonColor = (typeof PERSON_COLORS)[number];

export function normalizePersonColor(value: unknown): PersonColor | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  return (PERSON_COLORS as readonly string[]).includes(v) ? (v as PersonColor) : null;
}

/** The stored colour, or the one this place in family order falls on. */
export function personColorAt(stored: unknown, index: number): PersonColor {
  return normalizePersonColor(stored) ?? PERSON_COLORS[((index % PERSON_COLORS.length) + PERSON_COLORS.length) % PERSON_COLORS.length]!;
}
