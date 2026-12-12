import { rugCorners, styleInRoom } from '../../../utils/interiors.ts';
import { floorColors } from '../../../lib/interiors.ts';
import { arcPoints } from '../../../utils/architecture.ts';
import { shape } from '../../../utils/furnishing.ts';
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
        const paving = styleInRoom(s.experience?.interiors, s.activeFloor, room)?.paving;
        const tint = paving && paving !== 'original' ? floorColors[paving] : finishColors[texture];
        g.beginFill(parseInt(tint.slice(1), 16));
        for (const r of room.areas)
          g.drawRect(r.x * scale, r.z * scale, r.width * scale, r.depth * scale);
        g.endFill();
      }
    },
    [rooms, s.squareSize, s.floorTextureId, s.roomFinishes, s.experience, s.activeFloor],
  );
  const drawStairs = useCallback(
    (g: PixiGraphics) => {
      g.clear();
      const scale = s.squareSize;
      for (const c of s.architecture?.courtyards ?? []) {
        if (c.floor === s.activeFloor)
          g.lineStyle(1, 0x718568)
            .beginFill(c.finish === 'garden' ? 0xafc394 : 0xc6b595)
            .drawRect(c.x * scale, c.z * scale, c.width * scale, c.depth * scale)
            .endFill();
      }
      for (const c of s.architecture?.curves ?? []) {
        if (c.floor !== s.activeFloor) continue;
        g.lineStyle(c.thickness * scale, c.finish === 'glass' ? 0x3996a6 : 0x334455);
        arcPoints(c).forEach((p, i) =>
          i ? g.lineTo(p.x * scale, p.z * scale) : g.moveTo(p.x * scale, p.z * scale),
        );
      }
      for (const r of s.experience?.rugs ?? []) {
        if (r.floor === s.activeFloor)
          g.lineStyle(2, parseInt(r.thread.slice(1), 16))
            .beginFill(parseInt(r.color.slice(1), 16), 0.84)
            .drawPolygon(rugCorners(r).flatMap((p) => [p.x * scale, p.z * scale]))
            .endFill();
      }
      for (const r of s.architecture?.rooflights ?? []) {
        if (r.floor !== s.activeFloor) continue;
        g.lineStyle(1, 0x297481)
          .beginFill(0xc0e2e8, 0.42)
          .drawRect(r.x * scale, r.z * scale, r.width * scale, r.depth * scale)
          .endFill();
        for (let i = 1; i < r.bays; i++) {
          const z = (r.z + (i * r.depth) / r.bays) * scale;
          g.moveTo(r.x * scale, z).lineTo((r.x + r.width) * scale, z);
        }
        const mid = (r.x + r.width / 2) * scale;
        g.moveTo(mid, r.z * scale).lineTo(mid, (r.z + r.depth) * scale);
      }
      for (const o of s.experience?.objects ?? []) {
        if (o.hidden) continue;
        if (o.floor !== s.activeFloor) continue;

        g.lineStyle(1, 0x645543)
          .beginFill(
            o.lamp
              ? 0x65574a
              : o.finish
              ? parseInt(o.finish.slice(1), 16)
              : o.kind === 'plant'
              ? 0x567957
              : 0x9b7751,
          )
          .drawPolygon(shape(o).flatMap((p) => [p.x * scale, p.z * scale]))
          .endFill();
        if (o.lamp)
          g.beginFill(o.lamp.on ? parseInt(o.lamp.color.slice(1), 16) : 0x83796b)
            .drawCircle(o.x * scale, o.z * scale, 0.16 * scale)
            .endFill();
      }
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
    [s.activeFloor, s.squareSize, s.upperFloors, s.experience, s.architecture],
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
