import { Suspense, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import {
  defaultLamp,
  defaults,
  isLamp,
  MAX_LAMPS,
  objectKinds,
  type ObjectKind,
  type Furnishing,
} from '../../lib/experience.ts';
import { models } from '../../lib/models.ts';
import { type Viewpoint } from '../../lib/studio.ts';
import { navigation } from '../../utils/navigation.ts';
import { floorName, eyeAt, floorsOf } from '../../utils/floors.ts';
import { canWalkAt, type WalkPosition } from '../../utils/walking.ts';
import { movePiece, moveItem, decorIssue } from '../../utils/directEditing.ts';
import { degreesOf, rotationOf } from '../../utils/furnishing.ts';
import { fitFrame, furnitureDrag } from '../../utils/dragPlacement.ts';
import { wallBasis, placementsOverlap } from '../../utils/artworkGeometry.ts';
import WalkingCamera, { type WalkDirection } from '../Walking/WalkingCamera.tsx';
import GalleryScene from '../Canvas/3D/GalleryScene.tsx';

const idle = () => {};
const arrows: WalkDirection[] = ['left', 'forward', 'backward', 'right'];
const round = (n: number) => Math.round(n * 20) / 20;
export default function WalkEditor() {
  const s = useStore(),
    exp = s.experience ?? defaults;
  const setup = useMemo(() => gallerySetupFrom(s), [s]);
  const nav = useMemo(() => navigation(setup), [setup]);
  const [start] = useState<Viewpoint>(() => ({
    ...nav.plans[s.activeFloor].entrance,
    y: eyeAt(nav.elevations[s.activeFloor]),
    pitch: -0.14,
    yaw: 0,
  }));
  const input = useRef(new Set<WalkDirection>()),
    pose = useRef({ ...start });
  const [floor, level] = useState(s.activeFloor);
  const [selected, select] = useState(''),
    [adding, add] = useState<ObjectKind>(),
    [message, notify] = useState('');
  const [target, walk] = useState<Viewpoint | null>(null);
  const [finish, paint] = useState('#916148');
  const active = Math.min(floor, nav.plans.length - 1);
  const items = exp.objects.filter((o) => !o.hidden && o.floor === active);
  const item = items.find((o) => o.id === selected);
  const art = setup.placements.find((p) => p.id === selected);
  const walls = floorsOf(setup)[active].walls;
  const wallMap = useMemo(() => Object.fromEntries(walls.map((w) => [w.id, w])), [walls]);
  const wall = walls.find((w) => w.id === selected);
  const walking = !item && !adding && !art && !wall;
  function choose(id: string) {
    select(id);
    add(undefined);
    walk(null);
    notify('');
  }
  function change(o: Furnishing) {
    if (
      adding &&
      (exp.objects.length >= 80 ||
        (o.lamp && exp.objects.filter((t) => t.lamp).length >= MAX_LAMPS))
    )
      return notify('The gallery has reached its object or lamp limit.');
    const result = adding
      ? { experience: { ...exp, objects: [...exp.objects, o] } }
      : moveItem(setup, o);
    if (typeof result === 'string') return notify(result);
    const next = { ...setup, ...result };
    const issue = adding && decorIssue(setup, next);
    if (issue) return notify(issue);
    if (!canWalkAt(pose.current, navigation(next).plans[active].space))
      return notify('Step away from the destination before placing the piece.');
    s.edit((adding ? 'Place ' : 'Edit ') + models[o.kind].name, result);
    choose(o.id);
  }
  function floorClick(p: WalkPosition, f: number) {
    if (walking) {
      const dest = {
        ...p,
        y: eyeAt(nav.elevations[f]),
        pitch: pose.current.pitch,
        yaw: pose.current.yaw,
      };
      if (!nav.path(pose.current, dest)) return notify('Choose a reachable spot.');
      walk(dest);
      notify('');
      return;
    }
    if (!item && !adding) return;
    if (active !== f) return notify('Place items on the floor you are standing on.');
    const x = round(p.x + s.width / 2),
      z = round(p.z + s.height / 2);
    if (item) change(furnitureDrag(setup, item, wallMap).move(x, z, false));
    else if (adding)
      change({
        kind: adding,
        id: crypto.randomUUID(),
        floor: f,
        x,
        z,
        rotated: false,
        ...(isLamp(adding) ? { lamp: defaultLamp(adding) } : {}),
        ...(adding === 'fireplace' ? { audio: { kind: 'fire', range: 6, volume: 0.8 } } : {}),
      });
  }
  function nudge(u: number, h: number) {
    if (!art) return;
    if (!wallMap[art.wallId]) return notify('Stand on the same floor as the artwork.');
    const raw = { ...art, u: round(art.u + u), elevation: round(art.elevation + h) };
    const piece = fitFrame(raw, wallMap) ?? raw;
    const result = movePiece(setup, piece, wallMap, { nav });
    if (typeof result === 'string') return notify(result);
    s.edit('Adjust artwork', result);
    notify(
      setup.placements.some((p) => p.id !== piece.id && placementsOverlap(piece, p, wallMap))
        ? 'Placed on top of another artwork.'
        : '',
    );
  }
  function paintWall() {
    if (!wall) return;
    const t = wallBasis(wall),
      p = pose.current;
    const side =
      (p.z + s.height / 2 - wall.line.start.y) * t.x -
        (p.x + s.width / 2 - wall.line.start.x) * t.z >
      0
        ? 'front'
        : 'back';
    if (s.activeFloor !== active) s.switchFloor(active);
    useStore.getState().setWall(wall.id, { ...wall, [side]: { color: finish } });
    notify('Paint applied to this face.');
  }
  const manual = useMemo(() => () => walk(null), []);
  return (
    <section className="studio-section walk-edit">
      <div className="studio-controls">
        <button aria-pressed={walking} onClick={() => choose('')}>
          Walk
        </button>
        <select
          aria-label="Add in first person"
          value={adding ?? ''}
          onChange={(e) => {
            choose('');
            add((e.target.value || undefined) as ObjectKind | undefined);
          }}
        >
          <option value="">Add a model…</option>
          {objectKinds
            .filter((k) => k !== 'custom')
            .map((k) => (
              <option key={k} value={k}>
                {models[k].name}
              </option>
            ))}
        </select>
        <select
          aria-label="Edit in first person"
          value={item?.id ?? ''}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">Select a piece…</option>
          {items.map((o, i) => (
            <option key={o.id} value={o.id}>
              {i + 1} · {o.name ?? models[o.kind].name}
            </option>
          ))}
        </select>
        <small>{floorName(active)} · WASD to move · Drag to look around</small>
      </div>
      <div className="walk-stage">
        <Canvas dpr={[1, 1.5]} shadows camera={{ near: 0.03, far: 200 }}>
          <Suspense fallback={null}>
            {item && (
              <mesh
                raycast={() => null}
                position={[
                  item.x - s.width / 2,
                  nav.elevations[active] + 0.016,
                  item.z - s.height / 2,
                ]}
                rotation={[-Math.PI / 2, 0, rotationOf(item)]}
                scale={[
                  (models[item.kind].size[0] * (item.scale ?? 1) + 0.33) * 0.64,
                  (models[item.kind].size[1] * (item.scale ?? 1) + 0.33) * 0.64,
                  1,
                ]}
              >
                <ringGeometry args={[0.95, 1, 64]} />
                <meshBasicMaterial
                  color={item.locked ? '#dd714c' : '#f9c44e'}
                  transparent
                  opacity={0.88}
                  depthWrite={false}
                />
              </mesh>
            )}
            <GalleryScene
              setup={setup}
              artworks={s.artworks}
              onObjectClick={choose}
              onArtworkClick={choose}
              onFloorClick={floorClick}
              onWallClick={(id) => {
                if (!adding && !item) choose(id);
              }}
            />
          </Suspense>
          <WalkingCamera
            setup={setup}
            nav={nav}
            pose={pose}
            input={input}
            startAt={start}
            onFloor={level}
            restart={0}
            tourView={target}
            onArrive={manual}
            onManual={manual}
            onReady={idle}
            reduced={false}
          />
        </Canvas>
        <div className="walk-arrows">
          {arrows.map((d, i) => (
            <button
              key={d}
              aria-label={'Move ' + d}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                input.current.add(d);
                walk(null);
              }}
              onLostPointerCapture={() => input.current.delete(d)}
              onPointerUp={() => input.current.delete(d)}
            >
              {['←', '↑', '↓', '→'][i]}
            </button>
          ))}
        </div>
      </div>
      <div className="studio-controls walk-tools">
        {walking && (
          <span>Click the floor to walk. Select a model, painting or wall to edit it.</span>
        )}
        {adding && <strong>Click the floor to place {models[adding].name.toLowerCase()}.</strong>}
        {item && (
          <>
            <strong>{item.name ?? models[item.kind].name}</strong>
            {item.locked ? (
              <span>Locked in Layers</span>
            ) : (
              <>
                <button onClick={() => change({ ...item, angle: (degreesOf(item) + 345) % 360 })}>
                  Rotate −15°
                </button>
                <button onClick={() => change({ ...item, angle: (degreesOf(item) + 15) % 360 })}>
                  Rotate +15°
                </button>
                <input
                  aria-label="Piece finish"
                  type="color"
                  value={item.finish ?? models[item.kind].finish}
                  onChange={(e) => change({ ...item, finish: e.target.value })}
                />
                {item.lamp && (
                  <button
                    onClick={() => change({ ...item, lamp: { ...item.lamp!, on: !item.lamp!.on } })}
                  >
                    {item.lamp.on ? 'Switch off' : 'Switch on'}
                  </button>
                )}
                <small>Click the floor to move this piece.</small>
              </>
            )}
          </>
        )}
        {wall && (
          <>
            <strong>Wall face</strong>
            {wall.glass ? (
              'Glass partition'
            ) : (
              <>
                <input
                  aria-label="Wall paint"
                  type="color"
                  value={finish}
                  onChange={(e) => paint(e.target.value)}
                />
                <button onClick={paintWall}>Paint this side</button>
              </>
            )}
          </>
        )}
        {art && (
          <>
            <strong>{s.artworks[art.artworkId]?.title}</strong>
            <button onClick={() => nudge(-0.1, 0)}>Along −10 cm</button>
            <button onClick={() => nudge(0.1, 0)}>Along +10 cm</button>
            <button onClick={() => nudge(0, 0.1)}>Raise 10 cm</button>
            <button onClick={() => nudge(0, -0.1)}>Lower 10 cm</button>
          </>
        )}
        {!walking && <button onClick={() => choose('')}>Done</button>}
      </div>
      {message && <small role="status">{message}</small>}
    </section>
  );
}
