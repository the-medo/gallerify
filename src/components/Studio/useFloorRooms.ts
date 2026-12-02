import { useMemo } from 'react';
import { useStore } from '../../store/store.ts';
import { floorRooms } from '../../utils/floors.ts';

export const finishColors: Record<string, string> = {
  '1': '#c8af88',
  '2': '#84664f',
  '3': '#dacbad',
  '4': '#aea99e',
  '5': '#e6dcc9',
  '6': '#c5bfac',
  '7': '#bd846d',
  '8': '#777b77',
};
export function useFloorRooms() {
  const walls = useStore((s) => s.walls),
    width = useStore((s) => s.width),
    height = useStore((s) => s.height),
    step = useStore((s) => s.stepSize);
  return useMemo(
    () => floorRooms(width, height, Object.values(walls), step),
    [walls, width, height, step],
  );
}
