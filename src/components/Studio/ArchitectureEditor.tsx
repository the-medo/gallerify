import NumberField from './NumberField.tsx';
import { PlusIcon } from '@radix-ui/react-icons';
import { buildingIssue } from '../../utils/building.ts';
import { useEffect, useMemo, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import {
  hasArchitecture,
  curvePath,
  finishes,
  type Curve,
  type Courtyard,
} from '../../utils/architecture.ts';
import type { GallerySetup } from '../../lib/gallery.ts';
import { placementIssue, wallBasis } from '../../utils/artworkGeometry.ts';
import { wallIssue, windowGaps } from '../../utils/wallGeometry.ts';
import type { TWall, WallWindow } from '../../utils/types.ts';
import { decorIssue } from '../../utils/directEditing.ts';
import type { WalkPosition } from '../../utils/walking.ts';
import ExhibitionMap from './ExhibitionMap.tsx';

const tools = ['Curved wall', 'Window', 'Courtyard', 'Glass partition'] as const;
type Tool = (typeof tools)[number];
const round = (n: number) => Math.round(n * 100) / 100;
function blankWindow(w: TWall): WallWindow {
  const { length } = wallBasis(w);
  const half = Math.min(0.9, Math.max(0.15, length / 2 - 0.45));
  return {
    start: round(length / 2 - half),
    end: round(length / 2 + half),
    sill: 0.6,
    top: Math.min(2, round((w.height ?? 2.25) - 0.15)),
  };
}
// Keep the picker order stable when an earlier feature is edited.
function changeFeature<T extends { id: string }>(items: T[], value: T, remove: boolean) {
  if (remove) return items.filter((item) => item.id !== value.id);
  if (!items.some((item) => item.id === value.id)) return [...items, value];
  return items.map((item) => (item.id === value.id ? value : item));
}

// Try nearby positions for a new preview. The full placement and visitor
// checks still run when the user confirms the edit.
function nearby(
  origin: WalkPosition,
  dx: number,
  dz: number,
  accept: (p: WalkPosition) => boolean,
) {
  for (const [x, z] of [
    [dx, 0],
    [-dx, 0],
    [0, dz],
    [0, -dz],
    [dx, dz],
    [-dx, dz],
    [dx, -dz],
    [-dx, -dz],
  ]) {
    const p = { x: round(origin.x + x), z: round(origin.z + z) };
    if (accept(p)) return p;
  }
}
function partition(center: WalkPosition, length: number, vertical: boolean): TWall {
  const at = (d: number) => ({
    x: round(center.x + (vertical ? 0 : d)),
    y: round(center.z + (vertical ? d : 0)),
  });
  return {
    line: { start: at(-length / 2), end: at(length / 2) },
    id: 'draft',
    doors: false,
    glass: true,
    textureId: '1',
    thickness: 0.1,
  };
}

export default function ArchitectureEditor({ showRoof }: { showRoof: () => void }) {
  const s = useStore(),
    floor = s.activeFloor;
  const setup = useMemo(() => gallerySetupFrom(s), [s]);
  const walls = Object.values(s.walls);
  const architecture = s.architecture ?? { curves: [], courtyards: [] };
  const curves = architecture.curves.filter((c) => c.floor === floor);
  const courts = architecture.courtyards.filter((c) => c.floor === floor);
  const glassWalls = walls.filter((w) => w.glass);
  const counts = {
    'Curved wall': curves.length,
    Window: walls.reduce((n, w) => n + (w.windows?.length ?? 0), 0),
    Courtyard: courts.length,
    'Glass partition': glassWalls.length,
  };
  const center = { x: s.width / 2, z: s.height / 2 };
  const newCurve = (): Curve => ({
    ...center,
    id: '',
    floor,
    radius: 1.5,
    start: 120,
    sweep: 120,
    thickness: 0.2,
    height: 2.25,
    finish: 'plaster',
  });
  const newCourt = (): Courtyard => ({
    id: '',
    floor,
    x: center.x - 1.5,
    z: center.z - 1.5,
    width: 3,
    depth: 3,
    finish: 'garden',
  });
  const [tool, choose] = useState<Tool>('Curved wall');
  const [curve, setCurve] = useState(() => curves[0] ?? newCurve()),
    [court, setCourt] = useState(() => courts[0] ?? newCourt());
  const [wallId, setWall] = useState(
    Object.keys(s.selectedWallIds)[0] ?? walls.find((w) => w.windows?.length)?.id ?? walls[0].id,
  );
  const wall = s.walls[wallId] ?? walls[0];
  const [index, setIndex] = useState(-1),
    [pane, setPane] = useState(() => blankWindow(wall));
  const [standaloneMode, standalone] = useState(true),
    [mid, move] = useState({ ...center, z: round(s.height * 0.28) });
  const [length, resize] = useState(2),
    [vertical, rotate] = useState(false);
  const [message, setMessage] = useState(''),
    [error, warn] = useState('');
  function reset() {
    warn('');
    setMessage('');
  }
  function windowAt(w: TWall, i: number, at?: number, template = blankWindow(w)) {
    setIndex(i);
    const existing = w.windows?.[i];
    if (existing) {
      setPane(existing);
      return;
    }
    const gaps = windowGaps(w, s.walls);
    const gap =
      (at === undefined ? undefined : gaps.find((g) => at >= g.start && at <= g.end)) ??
      gaps.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
    if (!gap) {
      setPane(template);
      warn(
        w.glass
          ? 'Choose a solid wall for the window.'
          : 'There is no space for another window here. Choose a different wall or resize a window.',
      );
      return;
    }
    const size = round(Math.min(gap.end - gap.start, template.end - template.start));
    const middle =
      at ?? (w.windows?.length ? (gap.start + gap.end) / 2 : (template.start + template.end) / 2);
    const start = round(Math.max(gap.start, Math.min(middle - size / 2, gap.end - size)));
    setPane({ ...template, start, end: round(start + size) });
  }
  function selectWall(id: string, offset?: number) {
    reset();
    if (!id) {
      standalone(true);
      return;
    }
    standalone(false);
    setWall(id);
    if (tool === 'Window') {
      const w = s.walls[id];
      const i =
        w.windows?.findIndex(
          (p) => offset === undefined || (offset >= p.start && offset <= p.end),
        ) ?? -1;
      windowAt(w, i, offset);
    }
  }
  const free = standaloneMode || !s.walls[wallId];
  const savedCurve = curves.find((c) => c.id === curve.id);
  const savedCourt = courts.find((c) => c.id === court.id);
  const savedPane = wall.windows?.[index];
  // Undo and redo can replace a selected feature without changing its ID.
  useEffect(() => {
    if (savedCurve) setCurve(savedCurve);
  }, [savedCurve]);
  useEffect(() => {
    if (savedCourt) setCourt(savedCourt);
  }, [savedCourt]);
  useEffect(() => {
    if (savedPane) setPane(savedPane);
  }, [savedPane]);
  const editing =
    tool === 'Curved wall'
      ? !!savedCurve
      : tool === 'Courtyard'
      ? !!savedCourt
      : tool === 'Window'
      ? !!savedPane
      : !free && wall.glass;
  const glass = partition(mid, Math.max(0.25, length), vertical);
  const host = tool === 'Glass partition' && free ? glass : wall;
  const t = wallBasis(host);
  function addAnother() {
    reset();
    if (tool === 'Window') {
      windowAt(wall, -1, undefined, savedPane);
      return;
    }
    if (tool === 'Curved wall' && savedCurve) {
      const draft = { ...savedCurve, id: '' };
      const step = Math.max(1.25, round(draft.radius));
      const spot = nearby(
        draft,
        step,
        step,
        (p) =>
          !buildingIssue({
            ...setup,
            architecture: {
              ...architecture,
              curves: [...architecture.curves, { ...draft, ...p }],
            },
          }),
      );
      setCurve({ ...draft, ...spot });
      if (!spot) setMessage('Tap the plan to position the next curve.');
    }
    if (tool === 'Courtyard' && savedCourt) {
      const draft = { ...savedCourt, id: '' };
      const spot = nearby(
        draft,
        draft.width + 0.25,
        draft.depth + 0.25,
        (p) =>
          !buildingIssue({
            ...setup,
            architecture: {
              ...architecture,
              courtyards: [...architecture.courtyards, { ...draft, ...p }],
            },
          }),
      );
      setCourt({ ...draft, ...spot });
      if (!spot) setMessage('Tap the plan to position the next courtyard.');
    }
    if (tool === 'Glass partition') {
      const { start, end } = wall.line;
      const alongZ = start.x === end.x;
      const origin = { x: (start.x + end.x) / 2, z: (start.y + end.y) / 2 };
      const size = round(wallBasis(wall).length);
      const spot = nearby(
        origin,
        alongZ ? 1.25 : size + 0.25,
        alongZ ? size + 0.25 : 1.25,
        (p) => !wallIssue(partition(p, size, alongZ), s.width, s.height, walls),
      );
      rotate(alongZ);
      resize(size);
      move(spot ?? center);
      standalone(true);
    }
  }
  const selectFeature = (id: string) => {
    const c = curves.find((c) => c.id === id),
      r = courts.find((c) => c.id === id);
    if (c) {
      setCurve(c);
      choose('Curved wall');
    }
    if (r) {
      setCourt(r);
      choose('Courtyard');
    }
    reset();
  };
  function position(p: WalkPosition) {
    reset();
    const x = Math.round(p.x * 4) / 4,
      z = Math.round(p.z * 4) / 4;
    if (tool === 'Curved wall') setCurve({ ...curve, x, z });
    if (tool === 'Courtyard')
      setCourt({ ...court, x: round(x - court.width / 2), z: round(z - court.depth / 2) });
    if (tool === 'Glass partition') {
      standalone(true);
      move({ x, z });
    }
  }
  function apply(label: string, changes: Partial<GallerySetup>) {
    const changed = changes.walls ?? walls;
    if (changed.length > 480 || !changed.length) {
      warn('Keep between 1 and 480 straight walls.');
      return false;
    }
    if (changes.walls) {
      for (const w of changed) {
        const issue = wallIssue(w, s.width, s.height, changed);
        if (issue) {
          warn(issue);
          return false;
        }
      }
      const map = Object.fromEntries(changed.map((w) => [w.id, w]));
      for (const p of s.placements) {
        if (!s.walls[p.wallId]) continue;
        const issue = placementIssue(p, map);
        if (issue) {
          warn('Move ' + (s.artworks[p.artworkId]?.title || 'the artwork') + ' first. ' + issue);
          return false;
        }
      }
    }
    const next = {
      ...setup,
      ...changes,
      walls: floor ? setup.walls : changed,
      upperFloors: setup.upperFloors?.map((f, i) =>
        floor === i + 1 ? { ...f, walls: changed } : f,
      ),
    };
    const issue = decorIssue(setup, next);
    if (issue) {
      warn(issue);
      return false;
    }
    s.edit(label, { ...changes, activePresetId: null });
    warn('');
    setMessage(label + ' · applied');
    return true;
  }
  function save(remove = false) {
    const label = (remove ? 'Remove ' : editing ? 'Update ' : 'Add ') + tool.toLowerCase();
    if (tool === 'Curved wall' || tool === 'Courtyard') {
      const a = { ...architecture };
      const id = crypto.randomUUID();
      const arc = { ...curve, id: curve.id || id },
        yard = { ...court, id: court.id || id };
      if (tool === 'Curved wall') a.curves = changeFeature(architecture.curves, arc, remove);
      else a.courtyards = changeFeature(architecture.courtyards, yard, remove);
      if (apply(label, { architecture: hasArchitecture(a) ? a : undefined })) {
        if (tool === 'Curved wall')
          setCurve(remove ? a.curves.find((c) => c.floor === floor) ?? newCurve() : arc);
        else setCourt(remove ? a.courtyards.find((c) => c.floor === floor) ?? newCourt() : yard);
      }
    } else if (tool === 'Window') {
      const windows = (wall.windows ?? []).filter((_, i) => i !== index);
      if (!remove) windows.push(pane);
      windows.sort((a, b) => a.start - b.start);
      if (
        apply(label, {
          walls: walls.map((w) =>
            w === wall ? { ...wall, windows: windows.length ? windows : undefined } : w,
          ),
        })
      )
        windowAt(
          { ...wall, windows },
          remove && windows.length ? Math.min(index, windows.length - 1) : windows.indexOf(pane),
        );
    } else if (free) {
      if (!(length >= 0.25)) {
        warn('Choose a length of at least 25 cm.');
        return;
      }
      const id = crypto.randomUUID();
      if (apply(label, { walls: [...walls, { ...glass, id }] })) {
        setWall(id);
        standalone(false);
      }
    } else if (remove) {
      if (apply(label, { walls: walls.filter((w) => w !== wall) })) {
        const other = glassWalls.find((w) => w !== wall);
        standalone(!other);
        setWall((other ?? walls.find((w) => w !== wall)!).id);
      }
    } else
      apply(wall.glass ? 'Restore solid wall' : 'Convert to glass', {
        walls: walls.map((w) =>
          w === wall ? { ...wall, glass: wall.glass ? undefined : true } : w,
        ),
      });
  }
  const field = (label: string, value: number, set: (n: number) => void, step = 0.05) => (
    <label>
      {label}
      <NumberField
        step={step}
        value={value}
        onChange={(e) => {
          reset();
          set(Number(e.target.value));
        }}
      />
    </label>
  );
  const placingWall = tool === 'Window' || tool === 'Glass partition';
  const unavailable = tool === 'Courtyard' && floor !== (s.upperFloors?.length ?? 0);
  return (
    <section className="studio-section architecture">
      <div className="studio-controls architecture-tools">
        {tools.map((name) => (
          <button
            key={name}
            aria-pressed={name === tool}
            onClick={() => {
              choose(name);
              reset();
              if (name === 'Window') {
                const w = wall.glass
                  ? walls.find((w) => w.windows?.length) ?? walls.find((w) => !w.glass) ?? wall
                  : wall;
                setWall(w.id);
                windowAt(w, w.windows?.length ? 0 : -1);
              }
              if (name === 'Glass partition') {
                const selected = wall.glass ? wall : glassWalls[0];
                if (selected) setWall(selected.id);
                standalone(!selected);
              }
            }}
          >
            {name}
            {counts[name] > 0 && (
              <span className="architecture-count" aria-hidden="true">
                {counts[name]}
              </span>
            )}
          </button>
        ))}
        <button onClick={showRoof}>
          Rooflights{' '}
          <span className="architecture-count" aria-hidden="true">
            {architecture.rooflights?.filter((r) => r.floor === floor).length ?? 0}
          </span>
        </button>
        {editing && (
          <button className="architecture-another" onClick={addAnother}>
            <PlusIcon aria-hidden="true" />
            Add another
          </button>
        )}
      </div>
      <div className="curate-layout">
        <div>
          <ExhibitionMap
            setup={setup}
            floor={floor}
            label="Architecture plan"
            onPoint={position}
            onFeature={!placingWall ? selectFeature : undefined}
            pickCourts={tool === 'Courtyard'}
            onWall={placingWall ? selectWall : undefined}
          >
            <g pointerEvents="none" stroke="#be502c" fill="none">
              {tool === 'Curved wall' ? (
                <>
                  <polyline
                    points={curvePath(curve)}
                    strokeWidth={Math.max(0.08, curve.thickness)}
                  />
                  <circle cx={curve.x} cy={curve.z} r=".11" strokeWidth=".055" />
                  <line
                    x1={curve.x}
                    y1={curve.z}
                    x2={curve.x + curve.radius * Math.cos((curve.start * Math.PI) / 180)}
                    y2={curve.z + curve.radius * Math.sin((curve.start * Math.PI) / 180)}
                    strokeWidth=".05"
                    strokeDasharray=".16 .12"
                  />
                </>
              ) : tool === 'Courtyard' ? (
                <rect
                  x={court.x}
                  y={court.z}
                  width={Math.max(0, court.width)}
                  height={Math.max(0, court.depth)}
                  fill="#85ae79"
                  fillOpacity=".42"
                  strokeWidth=".08"
                />
              ) : (
                <g
                  transform={
                    'translate(' +
                    host.line.start.x +
                    ' ' +
                    host.line.start.y +
                    ') rotate(' +
                    (Math.atan2(t.z, t.x) * 180) / Math.PI +
                    ')'
                  }
                >
                  <line x2={t.length} strokeWidth={tool === 'Window' ? 0.08 : 0.24} />
                  {tool === 'Window' &&
                    wall.windows?.map(
                      (w, i) =>
                        i !== index && (
                          <line
                            key={w.start}
                            x1={w.start}
                            x2={w.end}
                            stroke="#a9e3ed"
                            strokeWidth=".17"
                          />
                        ),
                    )}

                  {tool === 'Window' && (
                    <>
                      <line x1={pane.start} x2={pane.end} strokeWidth=".36" />
                      <line x1={pane.start} x2={pane.end} stroke="#8be2ec" strokeWidth=".16" />
                    </>
                  )}
                  <circle r=".13" strokeWidth=".05" fill="#fff" />
                </g>
              )}
            </g>
          </ExhibitionMap>
          <p>
            {tool === 'Curved wall'
              ? 'Tap the plan to set the centre. Angles run clockwise from the right. Curves are freestanding dividers.'
              : tool === 'Courtyard'
              ? 'Tap to centre a walkable garden or terrace. Its edges cut through the roof on the top floor.'
              : tool === 'Window'
              ? 'Tap a window to edit it or a clear stretch of wall for a new one. Measure from the white dot.'
              : 'Tap open floor for a new partition, or tap a wall to change its material. Edit lengths and doorways in Floor plan.'}
          </p>
        </div>
        <div className="studio-section architecture-settings">
          {tool === 'Curved wall' ? (
            <>
              <label>
                Curved wall
                <select
                  value={editing ? curve.id : ''}
                  onChange={(e) => {
                    reset();
                    setCurve(curves.find((c) => c.id === e.target.value) ?? newCurve());
                  }}
                >
                  <option value="">New curved wall</option>
                  {curves.map((c, i) => (
                    <option key={c.id} value={c.id}>
                      Curve {i + 1} · {c.radius} m radius
                    </option>
                  ))}
                </select>
              </label>
              <div className="architecture-fields">
                {field('Centre X (m)', curve.x, (x) => setCurve({ ...curve, x }))}
                {field('Centre Z (m)', curve.z, (z) => setCurve({ ...curve, z }))}
                {field('Radius (m)', curve.radius, (radius) => setCurve({ ...curve, radius }))}
                {field('Height (m)', curve.height, (height) => setCurve({ ...curve, height }))}
                {field('Start (°)', curve.start, (start) => setCurve({ ...curve, start }), 5)}
                {field('Sweep (°)', curve.sweep, (sweep) => setCurve({ ...curve, sweep }), 5)}
                {field('Thickness (m)', curve.thickness, (thickness) =>
                  setCurve({ ...curve, thickness }),
                )}
                <label>
                  Finish
                  <select
                    value={curve.finish}
                    onChange={(e) => {
                      reset();
                      setCurve({ ...curve, finish: e.target.value as Curve['finish'] });
                    }}
                  >
                    {Object.keys(finishes).map((f) => (
                      <option key={f} value={f}>
                        {f[0].toUpperCase() + f.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          ) : tool === 'Courtyard' ? (
            <>
              <label>
                Courtyard
                <select
                  value={editing ? court.id : ''}
                  onChange={(e) => {
                    reset();
                    setCourt(courts.find((c) => c.id === e.target.value) ?? newCourt());
                  }}
                >
                  <option value="">New courtyard</option>
                  {courts.map((c, i) => (
                    <option key={c.id} value={c.id}>
                      Courtyard {i + 1} · {c.width} × {c.depth} m
                    </option>
                  ))}
                </select>
              </label>
              <div className="architecture-fields">
                {field('Left (m)', court.x, (x) => setCourt({ ...court, x }))}
                {field('Top (m)', court.z, (z) => setCourt({ ...court, z }))}
                {field('Width (m)', court.width, (width) => setCourt({ ...court, width }))}
                {field('Depth (m)', court.depth, (depth) => setCourt({ ...court, depth }))}
              </div>
              <label>
                Surface
                <select
                  value={court.finish}
                  onChange={(e) =>
                    setCourt({ ...court, finish: e.target.value as Courtyard['finish'] })
                  }
                >
                  <option value="garden">Lawn with stepping stones</option>
                  <option value="stone">Limestone paving</option>
                </select>
              </label>
              {unavailable ? (
                <p>Select the top floor to open the roof.</p>
              ) : (
                (!s.experience || s.experience.ceiling === 'open') && (
                  <p>
                    A plaster ceiling surrounds the courtyard while the ceiling setting is Open.
                  </p>
                )
              )}
            </>
          ) : (
            <>
              <label>
                Wall segment
                <select
                  value={tool === 'Glass partition' && free ? '' : wall.id}
                  onChange={(e) => selectWall(e.target.value)}
                >
                  {tool === 'Glass partition' && <option value="">New partition</option>}
                  {walls.map((w, i) => (
                    <option key={w.id} value={w.id}>
                      Wall {i + 1} · {round(wallBasis(w).length)} m
                      {w.glass
                        ? ' · Glass'
                        : w.windows?.length
                        ? ' · ' +
                          w.windows.length +
                          (w.windows.length === 1 ? ' window' : ' windows')
                        : ''}
                    </option>
                  ))}
                </select>
              </label>
              {tool === 'Window' ? (
                <>
                  <label>
                    Window
                    <select
                      value={editing ? index : -1}
                      onChange={(e) => {
                        reset();
                        windowAt(wall, Number(e.target.value));
                      }}
                    >
                      <option value="-1">New window</option>
                      {wall.windows?.map((w, i) => (
                        <option key={i} value={i}>
                          Window {i + 1} · {w.start}–{w.end} m
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="architecture-fields">
                    {field('Offset (m)', pane.start, (start) =>
                      setPane({ ...pane, start, end: round(start + pane.end - pane.start) }),
                    )}
                    {field('Width (m)', round(pane.end - pane.start), (width) =>
                      setPane({ ...pane, end: round(pane.start + width) }),
                    )}
                    {field('Sill (m)', pane.sill, (sill) =>
                      setPane({ ...pane, sill, top: round(sill + pane.top - pane.sill) }),
                    )}
                    {field('Height (m)', round(pane.top - pane.sill), (height) =>
                      setPane({ ...pane, top: round(pane.sill + height) }),
                    )}
                  </div>
                  <p>
                    Wall height {wall.height ?? 2.25} m. Leave 10 cm of solid wall on every side.
                  </p>
                </>
              ) : free ? (
                <div className="architecture-fields">
                  {field('Centre X (m)', mid.x, (x) => move({ ...mid, x }))}
                  {field('Centre Z (m)', mid.z, (z) => move({ ...mid, z }))}
                  {field('Length (m)', length, resize)}
                  <label>
                    Direction
                    <select
                      value={vertical ? 'z' : 'x'}
                      onChange={(e) => rotate(e.target.value === 'z')}
                    >
                      <option value="x">Horizontal</option>
                      <option value="z">Vertical</option>
                    </select>
                  </label>
                </div>
              ) : (
                <p>Glass keeps doorways open and blocks walking. Hang artwork on solid walls.</p>
              )}
            </>
          )}
          <div className="studio-controls">
            <button disabled={unavailable} onClick={() => save()}>
              {tool === 'Glass partition' && !free
                ? wall.glass
                  ? 'Restore solid wall'
                  : 'Convert to glass'
                : (editing ? 'Update ' : 'Add ') + tool.toLowerCase()}
            </button>
            {editing && <button onClick={() => save(true)}>Remove {tool.toLowerCase()}</button>}
          </div>
          {error ? <p role="alert">{error}</p> : message && <p role="status">{message}</p>}
        </div>
      </div>
    </section>
  );
}
