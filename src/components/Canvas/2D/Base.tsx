import { Graphics } from '@pixi/react';
import type { Graphics as PixiGraphics } from '@pixi/graphics';
import { useFloorRooms, finishColors } from '../../Studio/useFloorRooms.ts';
import { roomMaterial, stairRect, STAIR_RUN } from '../../../utils/floors.ts';
import React, { useCallback, useMemo } from 'react';
import { useStore } from '../../../store/store.ts';
import { createBase } from '../../../compute/createBase.ts';
import Line from './Line.tsx';
import Point from './Point.tsx';

interface BaseProps {}

const Base: React.FC<BaseProps> = () => {
  const stepSize = useStore((state) => state.stepSize);
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);

  const grid = useMemo(() => createBase({ width, height, stepSize }), [width, height, stepSize]);

  const rooms = useFloorRooms(),
    s = useStore();
  const draw = useCallback(
    (g: PixiGraphics) => {
      g.clear();
      const scale = s.squareSize;
      for (const room of rooms) {
        const texture = roomMaterial(
          { floorTextureId: s.floorTextureId, roomFinishes: s.roomFinishes },
          room,
        );
        g.beginFill(parseInt(finishColors[texture].slice(1), 16));
        for (const r of room.areas)
          g.drawRect(r.x * scale, r.z * scale, r.width * scale, r.depth * scale);
        g.endFill();
      }
    },
    [rooms, s.squareSize, s.floorTextureId, s.roomFinishes],
  );
  const drawStairs = useCallback(
    (g: PixiGraphics) => {
      g.clear();
      const scale = s.squareSize;
      s.upperFloors?.forEach(({ stair }, i) => {
        if (s.activeFloor !== i && s.activeFloor !== i + 1) return;
        const r = stairRect(stair),
          along = stair.axis === 'x';
        g.lineStyle(Math.max(1, scale * 0.06), 0x6a5a48)
          .beginFill(0xdac6a5)
          .drawRect(r.x * scale, r.z * scale, r.width * scale, r.depth * scale)
          .endFill();
        for (let j = 1; j < 10; j++) {
          const u = (j * STAIR_RUN) / 10;
          g.moveTo((r.x + (along ? u : 0)) * scale, (r.z + (along ? 0 : u)) * scale);
          g.lineTo((r.x + (along ? u : r.width)) * scale, (r.z + (along ? r.depth : u)) * scale);
        }
        const midX = (r.x + r.width / 2) * scale,
          midZ = (r.z + r.depth / 2) * scale;
        const sign = s.activeFloor === i ? 1 : -1;
        const dx = along ? sign * scale : 0,
          dz = along ? 0 : sign * scale;
        g.lineStyle(Math.max(2, scale * 0.06), 0x493c2d);
        g.moveTo(midX - dx * 0.5, midZ - dz * 0.5).lineTo(midX + dx * 0.5, midZ + dz * 0.5);
        g.moveTo(midX + dx * 0.25 - dz * 0.16, midZ + dz * 0.25 + dx * 0.16)
          .lineTo(midX + dx * 0.5, midZ + dz * 0.5)
          .lineTo(midX + dx * 0.25 + dz * 0.16, midZ + dz * 0.25 - dx * 0.16);
      });
    },
    [s.activeFloor, s.squareSize, s.upperFloors],
  );
  return (
    <>
      <Graphics draw={draw} />
      {Object.keys(grid.lines).map((lineKey) => (
        <Line key={lineKey} line={grid.lines[lineKey]} />
      ))}
      {Object.keys(grid.points).map((pointKey) => (
        <Point key={pointKey} point={grid.points[pointKey]} />
      ))}
      <Graphics draw={drawStairs} />
    </>
  );
};

export default Base;
