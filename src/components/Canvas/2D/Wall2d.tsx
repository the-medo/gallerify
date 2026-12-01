import { solidIntervals, WALL_THICKNESS } from '../../../utils/wallGeometry.ts';
import { wallBasis } from '../../../utils/artworkGeometry.ts';
import React, { useCallback } from 'react';
import { Graphics } from '@pixi/react';
import { Graphics as PixiGraphics } from '@pixi/graphics';
import { TWall } from '../../../utils/types.ts';
import { useStore } from '../../../store/store.ts';

interface Wall2dProps {
  wall: TWall;
}

const Wall2d: React.FC<Wall2dProps> = ({ wall }) => {
  const squareSize = useStore((state) => state.squareSize);

  const walls = useStore((state) => state.walls);
  const draw = useCallback(
    (g: PixiGraphics) => {
      g.clear();
      g.beginFill(0xff3300);
      g.lineStyle(squareSize * (wall.thickness ?? WALL_THICKNESS), 0x334455, 1);
      const basis = wallBasis(wall);
      for (const { start, end } of solidIntervals(wall, walls)) {
        g.moveTo(
          (wall.line.start.x + basis.x * start) * squareSize,
          (wall.line.start.y + basis.z * start) * squareSize,
        );
        g.lineTo(
          (wall.line.start.x + basis.x * end) * squareSize,
          (wall.line.start.y + basis.z * end) * squareSize,
        );
      }
      g.endFill();
    },
    [wall, walls, squareSize],
  );

  return <Graphics draw={draw} />;
};

export default Wall2d;
