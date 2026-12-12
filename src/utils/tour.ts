import type { Viewpoint } from '../lib/studio.ts';
import type { WalkPosition } from './walking.ts';
export function tourLeg(
  start: Viewpoint,
  end: Viewpoint,
  route: (WalkPosition & { y?: number })[],
) {
  const points = [
    start,
    ...route.map((p, i) => ({ ...p, y: p.y ?? (i === route.length - 1 ? end.y : start.y) })),
  ];
  const lengths = points
    .slice(1)
    .map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z, p.y - points[i].y));
  const distance = lengths.reduce((a, b) => a + b, 0);

  const yawDelta = Math.atan2(Math.sin(end.yaw - start.yaw), Math.cos(end.yaw - start.yaw));
  const duration = Math.max(
    0.75,
    distance / 2.35,
    Math.abs(yawDelta) / 1.7,
    Math.abs(end.pitch - start.pitch),
  );
  const ease = (t: number) => t * t * (3 - 2 * t);
  return {
    duration,
    sample(seconds: number): Viewpoint {
      const t = ease(Math.max(0, Math.min(1, seconds / duration)));
      let left = t * distance,
        x = end.x,
        z = end.z,
        y = end.y;
      for (let i = 0; i < lengths.length; i++) {
        if (left <= lengths[i] && lengths[i] > 0) {
          // Slow through turns without cutting across an obstacle or stair rail.
          const f = lengths.length === 1 ? left / lengths[i] : ease(left / lengths[i]);
          x = points[i].x + (points[i + 1].x - points[i].x) * f;
          z = points[i].z + (points[i + 1].z - points[i].z) * f;
          y = points[i].y + (points[i + 1].y - points[i].y) * f;
          break;
        }
        left -= lengths[i];
      }
      return {
        x,
        z,
        y,
        yaw: start.yaw + yawDelta * t,
        pitch: start.pitch + (end.pitch - start.pitch) * t,
      };
    },
  };
}
