import { stairRect, STAIR_RUN, type Stair } from '../../utils/floors.ts';
export function StairMark({ stair, up }: { stair: Stair; up: boolean }) {
  const r = stairRect(stair),
    along = stair.axis === 'x';
  return (
    <g pointerEvents="none">
      <rect
        x={r.x}
        y={r.z}
        width={r.width}
        height={r.depth}
        fill="#dfceac"
        stroke="#76674e"
        strokeWidth=".055"
      />
      {Array.from({ length: 9 }, (_, i) => {
        const u = ((i + 1) * STAIR_RUN) / 10;
        return (
          <line
            key={i}
            x1={r.x + (along ? u : 0)}
            x2={r.x + (along ? u : r.width)}
            y1={r.z + (along ? 0 : u)}
            y2={r.z + (along ? r.depth : u)}
            stroke="#9e8d70"
            strokeWidth=".045"
          />
        );
      })}
      <text
        x={r.x + r.width / 2}
        y={r.z + r.depth / 2}
        dominantBaseline="central"
        textAnchor="middle"
        fill="#40372a"
        stroke="#dfceac"
        strokeWidth=".1"
        paintOrder="stroke"
        fontSize=".5"
        fontWeight="bold"
      >
        {along ? (up ? '→' : '←') : up ? '↓' : '↑'}
      </text>
    </g>
  );
}
