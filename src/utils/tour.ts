import type { Viewpoint } from '../lib/studio.ts';
import type { WalkPosition } from './walking.ts';
export function tourLeg(start: Viewpoint, end: Viewpoint, route: WalkPosition[]) {
  const points = [start, ...route];
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z));
  const distance = lengths.reduce((a, b) => a + b, 0);
  const duration = Math.max(0.5, distance / 2.6);
  const yawDelta = Math.atan2(Math.sin(end.yaw - start.yaw), Math.cos(end.yaw - start.yaw));
  return {
    duration,
    sample(seconds: number): Viewpoint {
      const t = Math.max(0, Math.min(1, seconds / duration));
      let left = t * distance,
        x = end.x,
        z = end.z;
      for (let i = 0; i < lengths.length; i++) {
        if (left <= lengths[i] && lengths[i] > 0) {
          const f = left / lengths[i];
          x = points[i].x + (points[i + 1].x - points[i].x) * f;
          z = points[i].z + (points[i + 1].z - points[i].z) * f;
          break;
        }
        left -= lengths[i];
      }
      return {
        x,
        z,
        y: start.y + (end.y - start.y) * t,
        yaw: start.yaw + yawDelta * t,
        pitch: start.pitch + (end.pitch - start.pitch) * t,
      };
    },
  };
}
