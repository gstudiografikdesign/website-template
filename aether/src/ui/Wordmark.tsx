/**
 * Custom wordmark. Every crossbar floats free of its stems: the name already defies gravity.
 * Drawn on a 6 unit module, stroke 7.
 */
export const WORDMARK_VIEW = [0, 0, 516, 64] as const;
export const WORDMARK_PATH =
  'M4 60 36 4 68 60M25 60H47' +                       // A, the bar rests on the baseline, detached
  'M100 4V60M112 4.5H152M112 32H142M112 59.5H152' +   // E, bars detached from the stem
  'M178 4.5H234M206 16V60' +                          // T
  'M266 4V60M318 4V60M278 32H306' +                   // H
  'M350 4V60M362 4.5H402M362 32H392M362 59.5H402' +   // E
  'M434 4V60M446 4.5H472C484 4.5 490 11 490 19.5S484 34.5 472 34.5H446M470 44 492 60'; // R

export function Wordmark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={WORDMARK_VIEW.join(' ')} role="img" aria-label="AETHER" fill="none" stroke="currentColor" strokeWidth="7">
      <path d={WORDMARK_PATH} />
    </svg>
  );
}
