import { curvePath, type Architecture } from '../../utils/architecture.ts';
import { wallBasis } from '../../utils/artworkGeometry.ts';
import type { TWall } from '../../utils/types.ts';

export function PlanArchitecture({
  architecture,
  floor,
  onPick,
  pickCourts,
}: {
  architecture?: Architecture;
  floor: number;
  pickCourts?: boolean;
  onPick?: (id: string) => void;
}) {
  return (
    <g pointerEvents={onPick ? 'auto' : 'none'}>
      {architecture?.courtyards
        .filter((c) => c.floor === floor)
        .map((c) => (
          <rect
            key={c.id}
            x={c.x}
            y={c.z}
            width={c.width}
            height={c.depth}
            fill={c.finish === 'garden' ? '#afc394' : '#c6b595'}
            stroke="#718568"
            strokeWidth=".05"
            onClick={
              onPick && pickCourts
                ? (e) => {
                    e.stopPropagation();
                    onPick(c.id);
                  }
                : undefined
            }
          />
        ))}
      {architecture?.rooflights
        ?.filter((r) => r.floor === floor)
        .map((r) => (
          <g
            key={r.id}
            pointerEvents="none"
            transform={'translate(' + r.x + ' ' + r.z + ')'}
            stroke="#287383"
            strokeWidth=".045"
          >
            <rect
              width={r.width}
              height={r.depth}
              fill="#bbebf8"
              fillOpacity=".42"
              strokeDasharray=".16 .07"
            />
            <line x1={r.width / 2} x2={r.width / 2} y2={r.depth} />
            {Array.from({ length: r.bays - 1 }, (_, i) => (
              <line
                key={i}
                x2={r.width}
                y1={((i + 1) * r.depth) / r.bays}
                y2={((i + 1) * r.depth) / r.bays}
              />
            ))}
          </g>
        ))}
      {architecture?.curves
        .filter((c) => c.floor === floor)
        .map((c) => (
          <polyline
            key={c.id}
            fill="none"
            points={curvePath(c)}
            stroke={c.finish === 'glass' ? '#3996a6' : '#443e36'}
            strokeWidth={c.thickness}
            onClick={
              onPick && !pickCourts
                ? (e) => {
                    e.stopPropagation();
                    onPick(c.id);
                  }
                : undefined
            }
          />
        ))}
    </g>
  );
}
export function PlanWindows({ wall: w }: { wall: TWall }) {
  const t = wallBasis(w);
  return (
    <>
      {w.windows?.map(({ start, end }) => (
        <line
          key={start}
          pointerEvents="none"
          x1={w.line.start.x + t.x * start}
          y1={w.line.start.y + t.z * start}
          x2={w.line.start.x + t.x * end}
          y2={w.line.start.y + t.z * end}
          stroke="#a9e3ed"
          strokeWidth={(w.thickness ?? 0.25) * 0.66}
        />
      ))}
    </>
  );
}
