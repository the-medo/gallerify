import type { ObjectKind } from '../../lib/experience.ts';

const drawings: Record<ObjectKind, string> = {
  fireplace: 'M4 7h32v4H4zM7 11v22h6V16h14v17h6V11M4 33h32M20 31q-9-3 0-12 9 10 0 12',
  candles:
    'M5 33h30M8 33V17h6v16M17 33V11h6v22M26 33V21h6v12M20 8q-5 0 0-6 5 6 0 6M11 14q-4 0 0-6 4 6 0 6M29 18q-4 0 0-6 4 6 0 6',
  panel: 'M6 4h28v26H6zM10 8h20v17H10zM10 30v4m20-4v4M7 34h6m14 0h6M13 21l5-6 4 4 3-3 3 5',
  custom: 'M20 3 5 11v16l15 8 15-8V11zM5 11l15 8 15-8M20 19v16M12 7l15 8v7',
  bench: 'M4 19h32v5H4zM8 24v8m24-8v8M6 32h4m20 0h4',
  plant:
    'M13 21h14l-2 12H15zM20 21Q8 19 7 11Q16 10 20 21Q21 9 32 10Q30 19 20 21M20 20Q13 10 20 3Q27 10 20 20',
  sculpture: 'M13 22h14v11H13zM18 22C37 10 17 0 11 11S34 24 29 11S9 20 24 22',
  pedestal: 'M11 12h18v4H11zM13 16v17h14V16M13 30h14',
  column: 'M11 5h18v4H11zM11 29h18v4H11zM15 9v20m10 0V9m-5 0v20',
  chair:
    'M9 17v-6q0-4 4-4h14q4 0 4 4v6M6 28V18q3-4 6 0v4h16v-4q3-4 6 0v10zM9 28v5m22-5v5M12 21q8-4 16 0',
  sofa: 'M6 19v-5q0-4 4-4h20q4 0 4 4v5M3 28v-9h5v4h24v-4h5v9zM6 28v4m28-4v4M20 10v12',
  ottoman: 'M7 15c0-7 26-7 26 0s-26 7-26 0v11c0 6 26 6 26 0V15M11 30v2h18v-2',
  coffeeTable: 'M4 19h32v4H4zM10 23l-3 9m23-9 3 9M12 19v-4h13v4M16 15v-4h10v4',
  bistro: 'M6 12c0-6 28-6 28 0s-28 6-28 0M18 17v10l-6 4h16l-6-4V17',
  vitrine: 'M7 7h26v26H7zM7 22h26M16 22q-5-7 2-7v-4h4v4q7 0 2 7',
  easel: 'M20 3v5M10 8h20v17H10zM8 26h24M14 26l-4 7m16-7 4 7M14 20l5-4 3 2 4-5',
  desk: 'M4 14h32v4H4zM6 18v13h28V18M10 18v11m5-11v11m5-11v11m5-11v11m5-11v11M10 6h11v6H10zM15 12v2',
  barrier: 'M7 12v19m26 0V12M4 32h6m20 0h6M7 14q13 17 26 0M4 9a3 3 0 1 1 0 .1m26 0a3 3 0 1 1 0 .1',
  bookcase: 'M8 5h24v28H8zM8 14h24M8 23h24M13 7v7m4-7v7m6 2v7m4-7v7M13 25v8m4-8v8',
  olive:
    'M14 25h12l-2 8h-8zM20 25V12m-5 3 5 5 5-6M12 20Q3 16 12 10Q14 2 22 5Q30 4 30 12Q37 19 23 20',
  cactus:
    'M13 26h14l-3 7h-8zM17 26V8a3 3 0 0 1 6 0v18M17 21q-9 0-9-9h4q0 5 5 5M23 18q9 0 9-9h-4q0 5-5 5',
  amphora:
    'M15 5h10q-4 6 1 10q8 6-1 17H15q-9-11-1-17q5-4 1-10M16 10Q4 6 12 18m12-8q12-4 4 8M12 22h16',
  arch: 'M6 29h28v4H6zM9 29V16a11 11 0 0 1 22 0v13h-5V16a6 6 0 0 0-12 0v13M20 10v7m-3 3a3 3 0 1 1 0 .1',
  stones:
    'M7 29c0-6 26-6 26 0s-26 6-26 0M10 21c-1-6 20-7 20-2s-20 8-20 2M14 11c0-6 13-6 13 0s-13 6-13 0',
  tripod: 'M13 5h14l4 12H9zM20 17v15m-9 1 9-16 9 16',
  arcLamp: 'M4 32h12M10 32V14a9 9 0 1 1 18 0M21 21a7 7 0 0 1 14 0zM27 25h2',
  lantern: 'M10 10h20v23H10zM10 14h20M10 29h20M15 10a5 5 0 0 1 10 0M17 26v-7h6v7z',
  uplight: 'M8 32h24M20 32v-6M13 17l11-6 6 12-11 6zM11 11 8 8m8 0-1-4m6 2V3',
  pendant: 'M15 4h10M20 4v10M11 23a9 9 0 1 1 0 .1M15 22q0-3 3-4',
  ring: 'M15 4h10M20 4 5 23m15-19 15 19M20 4v15M5 24c0-7 30-7 30 0s-30 7-30 0M5 24v3c0 7 30 7 30 0v-3',
  linear: 'M7 6h6m14 0h6M10 6v16M30 6v16M4 22h32v6H4zM8 31h24',
  track: 'M5 5h30v4H5zM20 9v6M13 18l11-6 6 11-11 6zM23 31l1 2m4-5 2 4m2-7 3 2',
};
export default function ModelIcon({ kind }: { kind: ObjectKind }) {
  return (
    <svg viewBox="0 0 40 38" width="38" height="36" aria-hidden="true">
      <path
        stroke="currentColor"
        strokeWidth="1.65"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        d={drawings[kind]}
      />
    </svg>
  );
}
