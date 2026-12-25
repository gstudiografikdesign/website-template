export interface Chapter {
  id: string;
  index: string;
  name: string;
  range: [number, number];
  /** scroll position used for navigation, reduced motion and the static fallback */
  hero: number;
  headline: string[];
  copy?: string;
}

export const CHAPTERS: Chapter[] = [
  { id: 'beginning', index: '01', name: 'The Beginning', range: [0, 0.12], hero: 0, headline: ['EVERYTHING', 'BEGINS WITH', 'NOTHING.'], copy: 'Before motion, there was possibility.' },
  { id: 'origin', index: '02', name: 'The Origin', range: [0.12, 0.25], hero: 0.172, headline: ['MATTER', 'FINDS PURPOSE.'], copy: 'Precision begins at the smallest scale.' },
  { id: 'creation', index: '03', name: 'The Creation', range: [0.25, 0.4], hero: 0.396, headline: ['ENGINEERED', 'FROM THE', 'IMPOSSIBLE.'] },
  { id: 'heart', index: '04', name: 'The Heart', range: [0.4, 0.55], hero: 0.472, headline: ['POWER,', 'REDEFINED.'] },
  { id: 'awakening', index: '05', name: 'The Awakening', range: [0.55, 0.7], hero: 0.68, headline: ['IT’S ALIVE.'] },
  { id: 'gravity', index: '06', name: 'Beyond Gravity', range: [0.7, 0.85], hero: 0.826, headline: ['BEYOND', 'GRAVITY.'] },
  { id: 'arrival', index: '07', name: 'The Arrival', range: [0.85, 1], hero: 1, headline: ['THE FUTURE', 'HAS ARRIVED.'] },
];

export function chapterAt(p: number) {
  for (let i = CHAPTERS.length - 1; i >= 0; i--) if (p >= CHAPTERS[i].range[0]) return i;
  return 0;
}
