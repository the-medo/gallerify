import type { Atmosphere, RoomAudio } from '../lib/experience.ts';
import { inRoom, type FloorRoom } from './floors.ts';

export function sunPosition(a: Atmosphere, seconds: number) {
  const hour = (a.hour + (seconds * 24) / (60 * a.minutes)) % 24;
  const phase = ((hour - 6) * Math.PI) / 12;
  const height = Math.sin(phase);
  const day = Math.max(0, Math.min(1, (height + 0.19) * 2.65));
  return {
    hour,
    day,
    glow: Math.max(0, 1 - Math.abs(height) * 3),
    angle: phase,
    altitude: Math.max(0.08, Math.abs(height) * 1.21),
  };
}
export function audioForRoom(tracks: RoomAudio[] | undefined, floor: number, room?: FloorRoom) {
  if (!room || !tracks) return;
  for (let i = tracks.length - 1; i >= 0; i--)
    if (tracks[i].floor === floor && inRoom(room, tracks[i])) return tracks[i];
}
export function spatialMix(dx: number, dz: number, yaw: number, range: number) {
  const d = Math.hypot(dx, dz);
  return {
    gain: Math.max(0, 1 - d / range) ** 2,
    pan: (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(0.4, d),
  };
}
