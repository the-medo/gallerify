import useRecentMaterials from './RecentMaterials.tsx';
import { PlanArchitecture, PlanWindows } from '../Studio/PlanArchitecture.tsx';
import { useState } from 'react';
import { floorMaterials, floorTextureMap } from '../../utils/textures.ts';
import { floors, floorColors } from '../../lib/interiors.ts';
import { styleInRoom } from '../../utils/interiors.ts';
import { inRoom, roomMaterial, type FloorRoom } from '../../utils/floors.ts';
import { wallBasis } from '../../utils/artworkGeometry.ts';
import { solidIntervals } from '../../utils/wallGeometry.ts';
import { StairMark } from '../Studio/StairMark.tsx';
import { useFloorRooms, finishColors } from '../Studio/useFloorRooms.ts';
import TextureSelectorCard from './TextureSelectorCard.tsx';
import { useStore } from '../../store/store.ts';

function FloorFinishes() {
  const s = useStore(),
    rooms = useFloorRooms();
  const [picked, setRoom] = useState(-1);
  const room = rooms[picked];
  const plan = {
    walls: Object.values(s.walls),
    floorTextureId: s.floorTextureId,
    roomFinishes: s.roomFinishes,
  };
  function pattern(r: FloorRoom) {
    const paving = styleInRoom(s.experience?.interiors, s.activeFloor, r)?.paving;
    return paving === 'original' ? undefined : paving;
  }
  function roomColor(r: FloorRoom) {
    const choice = pattern(r);
    return choice ? floorColors[choice] : finishColors[roomMaterial(plan, r)];
  }
  const paving = room && pattern(room);
  const material = room ? roomMaterial(plan, room) : s.floorTextureId;
  const { choose, recent } = useRecentMaterials('floor', (id: string) =>
    room ? s.setRoomTexture(room, id) : s.setFloorTexture(id),
  );
  return (
    <section className="materials-section" aria-label="Floor textures">
      <div className="materials-heading">
        <div className="section-kicker">
          <span>04</span> Floor materials
        </div>
        <span className="selection-count" aria-live="polite">
          {paving ? floors[paving] : floorMaterials[material]?.name}
        </span>
      </div>
      <div className="room-scope">
        <label>
          Apply flooring to
          <select value={room ? picked : -1} onChange={(e) => setRoom(Number(e.target.value))}>
            <option value="-1">Floor default</option>
            {rooms.map((_, i) => (
              <option key={i} value={i}>
                Room {i + 1}
              </option>
            ))}
          </select>
        </label>
        {rooms.length > 1 && (
          <svg
            viewBox={`-.25 -.25 ${s.width + 0.5} ${s.height + 0.5}`}
            role="group"
            aria-label="Choose a room on the floor plan"
          >
            {rooms.map((r, i) => (
              <g
                key={i}
                role="button"
                aria-label={'Select room ' + (i + 1)}
                aria-pressed={i === picked}
                tabIndex={0}
                onClick={() => setRoom(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setRoom(i);
                  }
                }}
              >
                {r.areas.map((a) => (
                  <rect
                    key={a.x + ',' + a.z}
                    x={a.x}
                    y={a.z}
                    width={a.width}
                    height={a.depth}
                    fill={roomColor(r)}
                    opacity={i === picked ? 1 : 0.72}
                  />
                ))}
              </g>
            ))}
            <PlanArchitecture architecture={s.architecture} floor={s.activeFloor} />
            {Object.values(s.walls).flatMap((w) => {
              const b = wallBasis(w);
              return solidIntervals(w, s.walls).map((v, i) => (
                <line
                  key={w.id + i}
                  x1={w.line.start.x + b.x * v.start}
                  x2={w.line.start.x + b.x * v.end}
                  y1={w.line.start.y + b.z * v.start}
                  y2={w.line.start.y + b.z * v.end}
                  stroke={w.glass ? '#3996a6' : '#514d43'}
                  strokeWidth={w.thickness ?? 0.2}
                  pointerEvents="none"
                />
              ));
            })}
            {Object.values(s.walls).map((w) => (
              <PlanWindows key={w.id} wall={w} />
            ))}
            {s.upperFloors?.map(
              (f, i) =>
                (i === s.activeFloor || i + 1 === s.activeFloor) && (
                  <StairMark key={i} stair={f.stair} up={i === s.activeFloor} />
                ),
            )}
            {rooms.map((r, i) => (
              <g key={i} pointerEvents="none" transform={`translate(${r.label.x} ${r.label.z})`}>
                <circle
                  r={Math.min(0.62, s.width / 19)}
                  fill={picked === i ? '#314f48' : '#fff8e9'}
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={Math.min(0.7, s.width / 16)}
                  fill={picked === i ? 'white' : '#38372e'}
                >
                  {i + 1}
                </text>
              </g>
            ))}
          </svg>
        )}
      </div>
      {recent}
      <div className="texture-options">
        {Object.entries(floorMaterials).map(([id, m]) => (
          <TextureSelectorCard
            key={id}
            textureId={id}
            name={m.name}
            textureMap={floorTextureMap}
            onTextureSelect={choose}
            selected={!paving && material === id}
            disabled={false}
          />
        ))}
      </div>
      {room && (paving || s.roomFinishes?.some((f) => inRoom(room, f))) ? (
        <button className="room-reset" onClick={() => s.setRoomTexture(room)}>
          Use floor default
        </button>
      ) : (
        <p className="materials-caption">
          {room
            ? 'This room follows the floor default.'
            : 'Rooms inherit this material until you choose their own.'}
        </p>
      )}
    </section>
  );
}
export default function FloorTextureSelector() {
  const floor = useStore((s) => s.activeFloor);
  return <FloorFinishes key={floor} />;
}
