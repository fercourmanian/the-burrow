import type { ReactElement } from 'react';
import type { SeasonMark as Mark } from '../../../../shared/seasons.ts';

/**
 * The header greeting's little picture, one per season (shared/seasons.ts).
 * Presentational only: `currentColor` is the season's yellow fill, and the
 * details are drawn in the ink of the greeting's pill.
 */
const PICTURES: Record<Mark, ReactElement> = {
  tree: <><path d="M12 2l6 8h-3l4 6h-5v6h-4v-6H5l4-6H6z" fill="currentColor" /></>,
  sun: <><circle cx="12" cy="12" r="5" fill="currentColor" /><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2 2M17.4 17.4l2 2M4.6 19.4l2-2M17.4 6.6l2-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></>,
  pencil: <><path d="M4 20l1-5L16 4l4 4L9 19z" fill="currentColor" /><path d="M4 20l1-5 4 4z" fill="var(--on-house-blue)" /></>,
  leaf: <path d="M20 4C9 4 4 9 4 16c0 1.5.3 2.8.8 4C6 13 10 9 15 7c-4 3-7 7-8 13 9 0 13-6 13-16z" fill="currentColor" />,
  egg: <><path d="M12 2c4 0 7 7 7 12a7 7 0 0 1-14 0C5 9 8 2 12 2z" fill="currentColor" /><path d="M6 13l3-2 3 2 3-2 3 2" stroke="var(--house-blue)" strokeWidth="1.6" fill="none" strokeLinejoin="round" /></>,
  snow: <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />,
  flower: <><g fill="currentColor"><circle cx="12" cy="6" r="4" /><circle cx="18" cy="11" r="4" /><circle cx="15.5" cy="18" r="4" /><circle cx="8.5" cy="18" r="4" /><circle cx="6" cy="11" r="4" /></g><circle cx="12" cy="13" r="3" fill="var(--house-blue)" /></>,
  pumpkin: <><ellipse cx="12" cy="14" rx="10" ry="8" fill="currentColor" /><path d="M12 6c-1-2 0-4 2-4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /><path d="M8 12l2 2H6zM16 12l2 2h-4zM8 17q4 3 8 0" fill="var(--house-blue)" stroke="var(--house-blue)" strokeWidth="1.2" strokeLinejoin="round" /></>,
  'sun-may': <><circle cx="12" cy="12" r="5.5" fill="currentColor" /><path d="M12 1v3.5M12 19.5V23M1 12h3.5M19.5 12H23M4.2 4.2l2.5 2.5M17.3 17.3l2.5 2.5M4.2 19.8l2.5-2.5M17.3 6.7l2.5-2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><path d="M10 11h.01M14 11h.01M10 14q2 1.5 4 0" stroke="var(--house-blue)" strokeWidth="1.5" strokeLinecap="round" fill="none" /></>,
  cake: <><path d="M4 12h16v9H4z" fill="currentColor" /><path d="M4 15q2 2 4 0t4 0 4 0 4 0" stroke="var(--house-blue)" strokeWidth="1.6" fill="none" /><path d="M12 5v6" stroke="currentColor" strokeWidth="2" /><path d="M12 1c1.5 1.5 1.5 3 0 3s-1.5-1.5 0-3z" fill="currentColor" /></>,
};

export function SeasonMark({ mark }: { mark: string | undefined }) {
  const picture = mark && (PICTURES as Record<string, ReactElement>)[mark];
  if (!picture) return null;
  return <svg className="wall-season-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{picture}</svg>;
}
