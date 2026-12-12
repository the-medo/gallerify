import type { TWall } from './types.ts';
export type Scan = { width: number; height: number; ink: Uint8Array };
type Run = { from: number; to: number; first: number; last: number };
// Collect long continuous runs in both directions. Collapse parallel pixels into a
// single centerline, leaving real gaps (often doorways) between collinear runs.
export function detectWalls(
  scan: Scan,
  width: number,
  height: number,
  threshold: number,
  minimum: number,
) {
  const result: TWall['line'][] = [];
  for (const horizontal of [true, false]) {
    const length = horizontal ? scan.width : scan.height,
      rows = horizontal ? scan.height : scan.width;
    const span = horizontal ? width : height,
      depth = horizontal ? height : width;
    const min = Math.max(6, (minimum * length) / span);
    const runs: Run[] = [];
    for (let y = 0; y < rows; y++) {
      let start = -1;
      for (let x = 0; x <= length; x++) {
        const dark =
          x < length && scan.ink[horizontal ? y * scan.width + x : x * scan.width + y] < threshold;
        if (dark && start < 0) start = x;
        if (dark || start < 0) continue;
        if (x - start >= min) {
          let prev: Run | undefined;
          for (let i = runs.length - 1; i >= 0; i--) {
            const r = runs[i];
            if (
              r.last === y - 1 &&
              Math.abs(r.from - start) + Math.abs(r.to - x) < (x - start) * 0.25
            ) {
              prev = r;
              break;
            }
          }
          if (prev) prev.last = y;
          else runs.push({ from: start, to: x, first: y, last: y });
        }
        start = -1;
      }
    }
    const snap = (n: number, total: number) =>
      n < 0.17 ? 0 : total - n < 0.17 ? total : Math.round(n * 20) / 20;
    for (const r of runs) {
      if (((r.last + 1 - r.first) * depth) / rows > 0.65) continue;
      const across = snap(((r.first + r.last + 1) * depth) / (2 * rows), depth);
      const a = snap((r.from * span) / length, span),
        b = snap((r.to * span) / length, span);
      if (b - a < 0.25) continue;
      const point = (v: number) => (horizontal ? { x: v, y: across } : { x: across, y: v });
      result.push({ start: point(a), end: point(b) });
    }
  }
  return result.slice(0, 240);
}
