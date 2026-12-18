import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PensieveSlide } from '../client/src/api.ts';
import { albumCaption, leadOrStills } from '../client/src/wall/front/front.ts';
import { Masthead } from '../client/src/wall/front/Masthead.tsx';

/** The Daily Burrow with the shared Apple album (2026-12-18): stills lead, the family's own title, the album's words. */
const slide = (n: number, year = 2023): PensieveSlide => ({
  year, ago: 'hace tres años', people: [], place: null, src: `/api/panel/m/pensieve/asset/00000000-0000-4000-8000-00000000000${n}/preview`,
});

describe('the Daily Burrow with the shared album', () => {
  test('with no playable Live Photo the day\'s stills lead, held still; with one, the Live Photos lead alone', () => {
    const stills = [slide(1), slide(2)];
    expect(leadOrStills([], stills)).toEqual([{ slide: stills[0], motion: null }, { slide: stills[1], motion: null }]);
    const live = [{ slide: stills[1]!, motion: '/api/panel/m/pensieve/motion/x' }];
    expect(leadOrStills(live, stills)).toBe(live);
    expect(leadOrStills([], [{ ...slide(3), src: 'https://elsewhere.example/a.jpg' }])).toEqual([]);
  });

  test('an album still names its year and how long ago, never today\'s date', () => {
    expect(albumCaption(slide(1, 2023))).toEqual({ who: null, when: '2023 · hace tres años' });
  });

  test('a family\'s own paper title is set in type; the demo\'s names keep the kit\'s picture when it has one', () => {
    const html = renderToStaticMarkup(createElement(Masthead, { title: 'Diario Familiar' }));
    expect(html).toContain('Diario Familiar');
    expect(html).toContain('data-front-title="type"');
    expect(renderToStaticMarkup(createElement(Masthead, {}))).toContain('El Diario de la Madriguera');
  });
});
