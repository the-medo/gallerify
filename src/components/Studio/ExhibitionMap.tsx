import { rugCorners, styleInRoom } from '../../utils/interiors.ts';
import { floorColors } from '../../lib/interiors.ts';
import { overhead } from '../../lib/experience.ts';
import { models } from '../../lib/models.ts';
import { PlanArchitecture, PlanWindows } from './PlanArchitecture.tsx';
import { useId, useMemo, type MouseEvent } from 'react';
import type { ExhibitionScene } from '../../lib/publication.ts';
import { type FloorRoom, floorRooms, floorsOf, inRoom } from '../../utils/floors.ts';
import { outline } from '../../utils/furnishing.ts';
import { wallBasis } from '../../utils/artworkGeometry.ts';
import type { WalkPosition } from '../../utils/walking.ts';
import { solidIntervals } from '../../utils/wallGeometry.ts';
import { StairMark } from './StairMark.tsx';

type Props = {
  setup: ExhibitionScene;
  floor: number;
  selected?: string;
  viewBox?: string;
  isolated?: FloorRoom;
  showObjects?: 'lamps' | 'decor';
  room?: number;
  visited?: Set<string>;
  pose?: WalkPosition & { yaw: number };
  onPoint: (point: WalkPosition) => void;
  onObject?: (id: string) => void;
  onArt?: (id: string) => void;
  label: string;
  onWall?: (id: string, offset: number) => void;
  pickCourts?: boolean;
  onFeature?: (id: string) => void;
  children?: React.ReactNode;
};

export default function ExhibitionMap({
  setup,
  floor,
  pose,
  viewBox,
  isolated,
  visited,
  room,
  selected,
  showObjects,
  onPoint,
  onObject,
  onArt,
  label,
  onWall,
  onFeature,
  pickCourts,
  children,
}: Props) {
  const clip = useId();
  const { width, height, stepSize } = setup.dimensions;
  const plan = useMemo(() => floorsOf(setup)[floor], [setup, floor]);
  const rooms = useMemo(
    () => floorRooms(width, height, plan.walls, stepSize),
    [width, height, plan, stepSize],
  );
  const walls = useMemo(() => Object.fromEntries(plan.walls.map((w) => [w.id, w])), [plan]);
  const segments = useMemo(
    () =>
      plan.walls.flatMap((w) => {
        const t = wallBasis(w);
        return solidIntervals(w, walls).map(({ start, end }) => (
          <line
            key={w.id + ':' + start}
            x1={w.line.start.x + t.x * start}
            y1={w.line.start.y + t.z * start}
            x2={w.line.start.x + t.x * end}
            y2={w.line.start.y + t.z * end}
            strokeWidth={w.thickness ?? 0.25}
            stroke={w.glass ? '#3996a6' : '#443e36'}
          />
        ));
      }),
    [plan, walls],
  );
  function click(e: MouseEvent<SVGSVGElement>) {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      e.currentTarget.getScreenCTM()!.inverse(),
    );
    if (pt.x >= 0 && pt.y >= 0 && pt.x < width && pt.y < height) onPoint({ x: pt.x, z: pt.y });
  }
  const scale = Math.max(width, height) / 14;
  function artMark(id: string, x: number, z: number) {
    return (
      <circle
        key={id}
        cx={x}
        cy={z}
        r={Math.max(0.09, 0.225 * scale)}
        fill="#c9542e"
        stroke="#fff9ee"
        strokeWidth=".04"
        onClick={
          onArt
            ? (e) => {
                e.stopPropagation();
                onArt(id);
              }
            : undefined
        }
      />
    );
  }
  return (
    <svg
      className="exhibition-map"
      role="group"
      aria-label={label}
      viewBox={viewBox ?? [-0.4, -0.4, width + 0.8, height + 0.8].join(' ')}
      onClick={click}
    >
      {isolated && (
        <defs>
          <clipPath id={clip}>
            {isolated.areas.map((a, j) => (
              <rect
                key={j}
                x={a.x - 0.14}
                y={a.z - 0.14}
                width={a.width + 0.28}
                height={a.depth + 0.28}
              />
            ))}
          </clipPath>
        </defs>
      )}
      <g clipPath={isolated ? 'url(#' + clip + ')' : undefined}>
        {rooms.map((r, i) => {
          const paving = styleInRoom(setup.experience?.interiors, floor, r)?.paving;
          return (
            <g key={i}>
              {r.areas.map((a, j) => (
                <rect
                  key={j}
                  x={a.x}
                  y={a.z}
                  width={a.width}
                  height={a.depth}
                  fill={
                    room === i
                      ? '#eed09d'
                      : visited?.has(floor + '-' + i)
                      ? '#bcd5c6'
                      : paving && paving !== 'original'
                      ? floorColors[paving]
                      : '#ede7d9'
                  }
                />
              ))}
            </g>
          );
        })}
        {setup.experience?.rugs
          ?.filter((r) => r.floor === floor)
          .map((r) => (
            <polygon
              key={r.id}
              pointerEvents="none"
              points={rugCorners(r)
                .map((p) => p.x + ',' + p.z)
                .join(' ')}
              fill={r.color}
              fillOpacity={0.76}
              stroke={r.thread}
              strokeWidth=".085"
            />
          ))}
        <PlanArchitecture
          architecture={setup.architecture}
          floor={floor}
          onPick={onFeature}
          pickCourts={pickCourts}
        />
        {setup.upperFloors?.map(({ stair }, i) =>
          floor === i || floor === i + 1 ? (
            <StairMark key={i} stair={stair} up={floor === i} />
          ) : null,
        )}
        {segments}
        {plan.walls.map((w) => (
          <PlanWindows key={w.id} wall={w} />
        ))}
        {onWall &&
          plan.walls.map((w) => (
            <line
              key={w.id}
              x1={w.line.start.x}
              y1={w.line.start.y}
              x2={w.line.end.x}
              y2={w.line.end.y}
              stroke="transparent"
              strokeWidth={Math.max(0.55, 0.65 * scale)}
              style={{ cursor: 'pointer' }}
              onClick={(e) => {
                e.stopPropagation();
                const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                  e.currentTarget.getScreenCTM()!.inverse(),
                );
                const t = wallBasis(w);
                onWall(w.id, (point.x - w.line.start.x) * t.x + (point.y - w.line.start.y) * t.z);
              }}
            />
          ))}
        {setup.experience?.objects
          .filter((o) => !o.hidden && o.floor === floor && (!showObjects || o.id !== selected))
          .sort((a, b) => Number(overhead(a.kind)) - Number(overhead(b.kind)))
          .map((o) => {
            const active = !showObjects || !!o.lamp === (showObjects === 'lamps');
            return (
              <g
                key={o.id}
                opacity={active ? 1 : 0.52}
                pointerEvents={active ? 'auto' : 'none'}
                onClick={
                  onObject
                    ? (e) => {
                        e.stopPropagation();
                        onObject(o.id);
                      }
                    : undefined
                }
              >
                <title>{o.name ?? models[o.kind].name}</title>
                <polygon
                  points={outline(o)}
                  fill={
                    o.id === selected
                      ? '#ca532f'
                      : o.lamp
                      ? '#635344'
                      : o.finish ?? models[o.kind].finish
                  }
                  fillOpacity={overhead(o.kind) ? 0.25 : 1}
                />
                {o.lamp && (
                  <circle
                    cx={o.x}
                    cy={o.z}
                    r={Math.max(0.15, 0.21 * scale)}
                    fill={o.lamp.on ? o.lamp.color : '#82797a'}
                    stroke="#604729"
                    strokeWidth=".065"
                    strokeDasharray={overhead(o.kind) ? '.115 .052' : undefined}
                  />
                )}
              </g>
            );
          })}
        {rooms.map((r, i) => {
          const chapter = setup.experience?.chapters.find((c) => c.floor === floor && inRoom(r, c));
          if (pose && !chapter) return null;
          return (
            <text
              key={i}
              x={r.label.x}
              y={r.label.z}
              fill="#44352c"
              fontSize={0.76 * scale}
              stroke="#fff9ee"
              strokeWidth={0.15 * scale}
              paintOrder="stroke"
              textAnchor="middle"
              dominantBaseline="middle"
              pointerEvents="none"
            >
              {chapter ? chapter.name.slice(0, 12) : i + 1}
            </text>
          );
        })}
        {setup.placements.map((p) => {
          const wall = walls[p.wallId];
          if (!wall) return null;
          const t = wallBasis(wall),
            offset = ((wall.thickness ?? 0.25) / 2 + 0.11) * p.side;
          return artMark(
            p.id,
            wall.line.start.x + t.x * p.u - t.z * offset,
            wall.line.start.y + t.z * p.u + t.x * offset,
          );
        })}
        {onArt &&
          setup.experience?.objects.map(
            (o) => !o.hidden && o.artworkId && o.floor === floor && artMark(o.id, o.x, o.z),
          )}
        {children}
        {pose && (
          <g
            pointerEvents="none"
            transform={
              'translate(' +
              (pose.x + width / 2) +
              ' ' +
              (pose.z + height / 2) +
              ') rotate(' +
              (-pose.yaw * 180) / Math.PI +
              ') scale(' +
              scale +
              ')'
            }
          >
            <path
              d="M0 -0.85L.45 .42 0 .25 -.45 .42Z"
              fill="#204b96"
              stroke="#fff"
              strokeWidth=".1"
            />
          </g>
        )}
      </g>
    </svg>
  );
}
