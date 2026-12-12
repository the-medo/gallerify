import ColorTools from './ColorTools.tsx';
import NumberField from './NumberField.tsx';
import TraceEditor from './TraceEditor.tsx';
import { PlanArchitecture, PlanWindows } from '../Studio/PlanArchitecture.tsx';
import { outline } from '../../utils/furnishing.ts';
import { buildingIssue } from '../../utils/building.ts';
import { floorsOf, type Stair, floorName } from '../../utils/floors.ts';
import { StairMark } from './StairMark.tsx';
import { splitWall, mergeWalls, wallAttachments } from '../../utils/editWalls.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import type { GallerySetup } from '../../lib/gallery.ts';
import type { TWall, TPoint, Finish } from '../../utils/types.ts';
import { wallBasis, outerSize } from '../../utils/artworkGeometry.ts';
import { solidIntervals, wallIssue } from '../../utils/wallGeometry.ts';
import { navigation } from '../../utils/navigation.ts';
import { wallMaterials } from '../../utils/textures.ts';
import { moods, type Lighting } from '../../lib/studio.ts';

export default function FloorEditor() {
  const [importing, showImport] = useState(false),
    [guide, setGuide] = useState(''),
    [opacity, setOpacity] = useState(0.6);
  const state = useStore();
  const building = useMemo(() => gallerySetupFrom(state), [state]);
  const setup = useMemo(
    () => ({ ...building, ...floorsOf(building)[state.activeFloor] }),
    [building, state.activeFloor],
  );
  const [selected, setSelected] = useState(Object.keys(state.selectedWallIds)[0] ?? '');
  const wall = state.walls[selected] ?? setup.walls[0];
  const [tool, setTool] = useState<'select' | 'draw' | 'move' | 'entrance'>('select');
  const [draft, setDraft] = useState<TWall>(wall),
    [first, setFirst] = useState<TPoint | null>(null),
    [issue, setIssue] = useState('');
  const svg = useRef<SVGSVGElement>(null);
  const nav = useMemo(
    () => navigation(building).plans[state.activeFloor],
    [building, state.activeFloor],
  );
  const [floor, setFloor] = useState({ width: state.width, height: state.height });
  const [split, setSplit] = useState(1),
    [mergeId, setMergeId] = useState('');
  const [opening, setOpening] = useState({ start: 0.5, end: 1.5 });
  useEffect(() => {
    setDraft(wall);
    setFirst(null);
  }, [wall]);
  useEffect(
    () => setFloor({ width: state.width, height: state.height }),
    [state.width, state.height],
  );
  function cancel() {
    setTool('select');
    setDraft(wall);
    setFirst(null);
    setIssue('');
  }
  function apply(label: string, changes: Partial<GallerySetup>) {
    const next = { ...setup, ...changes };
    if (next.walls.length < 1 || next.walls.length > 480) {
      setIssue('Keep between 1 and 480 walls.');
      return false;
    }
    if (
      ![next.dimensions.width, next.dimensions.height].every(
        (v) => Number.isFinite(v) && v >= 4 && v <= 30,
      )
    ) {
      setIssue('Floor dimensions must be between 4 and 30 m.');
      return false;
    }
    for (const w of next.walls) {
      const invalid = wallIssue(w, next.dimensions.width, next.dimensions.height, next.walls);
      if (
        invalid ||
        !(
          Number.isFinite(w.height ?? 2.25) &&
          (w.height ?? 2.25) >= 1 &&
          (w.height ?? 2.25) <= 6
        ) ||
        !((w.thickness ?? 0.25) >= 0.1 && (w.thickness ?? 0.25) <= 0.6)
      ) {
        setIssue(invalid ?? 'Wall height must be 1–6 m and thickness 0.1–0.6 m.');
        return false;
      }
    }
    const plans = floorsOf(building);
    for (const [i, plan] of plans.entries()) {
      if (
        i !== state.activeFloor &&
        plan.walls.some((w) =>
          wallIssue(w, next.dimensions.width, next.dimensions.height, plan.walls),
        )
      ) {
        setIssue('The footprint must contain the walls on ' + floorName(i) + '.');
        return false;
      }
    }
    const candidate = {
      ...building,
      dimensions: next.dimensions,
      walls: state.activeFloor === 0 ? next.walls : building.walls,
      upperFloors: building.upperFloors?.map((f, i) =>
        i + 1 === state.activeFloor ? { ...f, walls: next.walls } : f,
      ),
    };
    const stairIssue = buildingIssue(candidate);
    if (stairIssue) {
      setIssue(stairIssue);
      return false;
    }
    if (
      plans.some(
        (p) =>
          p.roomFinishes?.some(
            (f) => f.x >= next.dimensions.width || f.z >= next.dimensions.height,
          ),
      )
    ) {
      setIssue('Clear room finishes outside the new footprint first.');
      return false;
    }
    const { placements, tour, smaller, displaced } = wallAttachments(
      building,
      { ...candidate, placements: next.placements },
      state.activeFloor,
      !!changes.placements,
    );
    const titles = (works: typeof placements) =>
      works.map((p) => state.artworks[p.artworkId]?.title ?? 'Artwork').join(', ');
    if (
      smaller.length &&
      !window.confirm(
        'Reduce the following works proportionally to fit the wall? ' + titles(smaller),
      )
    )
      return false;
    if (
      displaced.length &&
      !window.confirm(
        'There is no solid support for these works. Return them to the library? ' +
          titles(displaced),
      )
    )
      return false;
    state.edit(label, { ...changes, activePresetId: null, placements, tour });
    setIssue('');
    setFirst(null);
    return true;
  }
  function commitWall() {
    const exists = !!state.walls[draft.id];
    if (
      apply(exists ? 'Edit wall' : 'Draw wall', {
        walls: exists
          ? setup.walls.map((w) => (w.id === draft.id ? draft : w))
          : [...setup.walls, draft],
      })
    ) {
      setSelected(draft.id);
      setTool('select');
    }
  }
  const eventPoint = (e: React.PointerEvent<SVGSVGElement>) => {
    const local = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
    return {
      x: Math.min(state.width, Math.max(0, Math.round(local.x * 4) / 4)),
      y: Math.min(state.height, Math.max(0, Math.round(local.y * 4) / 4)),
    };
  };
  function gesture(to: TPoint, start: TPoint) {
    if (tool === 'draw') {
      const end =
        Math.abs(to.x - start.x) >= Math.abs(to.y - start.y)
          ? { x: to.x, y: start.y }
          : { x: start.x, y: to.y };
      setDraft((current) => ({ ...current, line: { start, end } }));
    }
    if (tool === 'move') {
      const shift = (p: TPoint) => ({ x: p.x + to.x - start.x, y: p.y + to.y - start.y });
      setDraft({ ...wall, line: { start: shift(wall.line.start), end: shift(wall.line.end) } });
    }
  }
  const attached = setup.placements.filter((p) => p.wallId === draft.id);
  if (importing)
    return (
      <section className="studio-section">
        <TraceEditor
          width={state.width}
          height={state.height}
          walls={setup.walls}
          guide={(url) => {
            setGuide(url);
            showImport(false);
          }}
          importWalls={(walls) => apply('Import floor plan', { walls })}
          cancel={() => {
            showImport(false);
            cancel();
          }}
        />
        {issue && <p role="alert">{issue}</p>}
      </section>
    );
  const coord = (key: 'start' | 'end', axis: 'x' | 'y', v: number) =>
    setDraft({ ...draft, line: { ...draft.line, [key]: { ...draft.line[key], [axis]: v } } });
  return (
    <section
      className="studio-section"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && tool !== 'select') {
          e.preventDefault();
          cancel();
        }
      }}
    >
      <div className="studio-controls">
        {(['select', 'draw', 'move', 'entrance'] as const).map((t) => (
          <button
            hidden={t === 'entrance' && state.activeFloor > 0}
            key={t}
            aria-pressed={tool === t}
            onClick={() => {
              cancel();
              setTool(t);
              if (t === 'draw')
                setDraft({
                  id: crypto.randomUUID(),
                  doors: false,
                  textureId: '1',
                  line: { start: { x: 1, y: 1 }, end: { x: 2, y: 1 } },
                });
            }}
          >
            {t === 'draw'
              ? 'Draw wall'
              : t === 'move'
              ? 'Move wall'
              : t === 'entrance'
              ? 'Place entrance'
              : 'Select wall'}
          </button>
        ))}
        <button
          onClick={() => {
            cancel();
            showImport(true);
          }}
        >
          Import image
        </button>
        {guide && (
          <>
            <label>
              Guide opacity
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(+e.target.value)}
              />
            </label>
            <button onClick={() => setGuide('')}>Remove guide</button>
          </>
        )}
      </div>
      <svg
        ref={svg}
        className="floor-map"
        data-health-focus="true"
        tabIndex={-1}
        viewBox={`-0.5 -0.5 ${state.width + 1} ${state.height + 1}`}
        aria-label="Floor plan in meters"
        onPointerDown={(e) => {
          if (tool === 'select') return;
          const p = eventPoint(e);
          if (tool === 'entrance') {
            const entrance = { x: p.x - state.width / 2, z: p.y - state.height / 2 };
            if (navigation({ ...building, entrance }).valid) {
              state.edit('Move entrance', { entrance });
              cancel();
            } else setIssue('Choose clear floor space for the entrance.');
            return;
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          setFirst(p);
          gesture(p, p);
        }}
        onPointerMove={(e) => {
          if (first) gesture(eventPoint(e), first);
        }}
        onPointerUp={() => setFirst(null)}
        onPointerCancel={cancel}
      >
        <rect width={state.width} height={state.height} fill="#f5eddb" />
        {guide && (
          <image
            href={guide}
            width={state.width}
            height={state.height}
            preserveAspectRatio="none"
            pointerEvents="none"
            opacity={opacity}
          />
        )}
        <PlanArchitecture architecture={building.architecture} floor={state.activeFloor} />
        {building.experience?.objects
          .filter((o) => !o.hidden && o.floor === state.activeFloor)
          .map((o) => {
            return (
              <polygon
                key={o.id}
                points={outline(o)}
                fill={o.lamp ? (o.lamp.on ? o.lamp.color : '#625a52') : o.finish ?? '#a58467'}
                stroke={o.lamp ? '#614625' : undefined}
                strokeWidth=".05"
                pointerEvents="none"
              />
            );
          })}
        {building.upperFloors?.map(
          (f, i) =>
            (i === state.activeFloor || i + 1 === state.activeFloor) && (
              <StairMark key={i} stair={f.stair} up={i === state.activeFloor} />
            ),
        )}
        {setup.walls.map((w) => {
          const b = wallBasis(w);
          return (
            <g
              key={w.id}
              onPointerDown={(e) => {
                if (tool === 'select') {
                  e.stopPropagation();
                  setSelected(w.id);
                }
              }}
            >
              <line
                x1={w.line.start.x}
                y1={w.line.start.y}
                x2={w.line.end.x}
                y2={w.line.end.y}
                stroke="transparent"
                strokeWidth={0.55}
              />
              {solidIntervals(w, state.walls).map(({ start, end }, i) => (
                <line
                  key={i}
                  x1={w.line.start.x + b.x * start}
                  y1={w.line.start.y + b.z * start}
                  x2={w.line.start.x + b.x * end}
                  y2={w.line.start.y + b.z * end}
                  stroke={w.id === wall.id ? '#486a90' : w.glass ? '#3996a6' : '#514e45'}
                  strokeWidth={w.thickness ?? 0.25}
                />
              ))}
            </g>
          );
        })}
        {setup.walls.map((w) => (
          <PlanWindows key={w.id} wall={w} />
        ))}
        {draft !== wall && (
          <line
            x1={draft.line.start.x}
            y1={draft.line.start.y}
            x2={draft.line.end.x}
            y2={draft.line.end.y}
            stroke="#a95e36"
            strokeDasharray=".25 .12"
            strokeWidth=".14"
            pointerEvents="none"
          />
        )}
        {attached.length > 0 &&
          wallBasis(draft).length > 0 &&
          attached.map((p) => {
            const t = wallBasis(draft),
              old = wallBasis(wall);
            const center =
              t.length * (t.x * old.x + t.z * old.z < 0 ? 1 - p.u / old.length : p.u / old.length);
            const half = outerSize(p).width / 2;
            const side =
              p.side *
              (t.x * old.x + t.z * old.z < 0 ? -1 : 1) *
              ((draft.thickness ?? 0.25) / 2 + 0.06);
            return (
              <line
                key={p.id}
                pointerEvents="none"
                stroke="#367f79"
                strokeWidth=".085"
                x1={draft.line.start.x + (center - half) * t.x - side * t.z}
                x2={draft.line.start.x + (center + half) * t.x - side * t.z}
                y1={draft.line.start.y + (center - half) * t.z + side * t.x}
                y2={draft.line.start.y + (center + half) * t.z + side * t.x}
              />
            );
          })}
        <circle
          cx={nav.entrance.x + state.width / 2}
          cy={nav.entrance.z + state.height / 2}
          r=".22"
          fill="#427248"
          pointerEvents="none"
        />
      </svg>
      {!!attached.length && (
        <small>
          {attached.length} attached {attached.length === 1 ? 'work' : 'works'} · Frames move with
          this wall and keep their hanging height where possible.
        </small>
      )}
      <label>
        Selected wall
        <select
          value={wall.id}
          onChange={(e) => {
            setTool('select');
            setSelected(e.target.value);
          }}
        >
          {setup.walls.map((w, i) => (
            <option value={w.id} key={w.id}>
              Wall {i + 1}
            </option>
          ))}
        </select>
      </label>
      <div className="studio-controls">
        {(['start', 'end'] as const).flatMap((k) =>
          (['x', 'y'] as const).map((a) => (
            <label key={k + a}>
              {k} {a} (m)
              <NumberField
                step=".25"
                value={draft.line[k][a]}
                onChange={(e) => coord(k, a, Number(e.target.value))}
              />
            </label>
          )),
        )}
        {(['height', 'thickness'] as const).map((k) => (
          <label key={k}>
            Wall {k} (m)
            <NumberField
              step=".05"
              value={draft[k] ?? (k === 'height' ? 2.25 : 0.25)}
              onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <div className="studio-controls">
        <label>
          Opening from (m)
          <NumberField
            step=".05"
            value={opening.start}
            onChange={(e) => setOpening({ ...opening, start: Number(e.target.value) })}
          />
        </label>
        <label>
          Opening to (m)
          <NumberField
            step=".05"
            value={opening.end}
            onChange={(e) => setOpening({ ...opening, end: Number(e.target.value) })}
          />
        </label>
        <button
          onClick={() =>
            setDraft({
              ...draft,
              openings: [...(draft.openings ?? []), opening].sort((a, b) => a.start - b.start),
            })
          }
        >
          Add doorway
        </button>
        {(draft.openings ?? []).map((o, i) => (
          <button
            key={i}
            onClick={() =>
              setDraft({ ...draft, openings: draft.openings?.filter((_, j) => i !== j) })
            }
          >
            Remove doorway {o.start}–{o.end} m
          </button>
        ))}
      </div>
      <div className="studio-controls">
        <button onClick={commitWall}>Apply wall</button>
        <button onClick={cancel}>Cancel changes</button>
        <button
          onClick={() =>
            apply('Delete wall', { walls: setup.walls.filter((w) => w.id !== wall.id) })
          }
        >
          Delete wall
        </button>
      </div>
      <details>
        <summary>Split or merge walls</summary>
        <div className="studio-controls">
          <label>
            Split distance (m)
            <NumberField
              step=".25"
              value={split}
              onChange={(e) => setSplit(Number(e.target.value))}
            />
          </label>
          <button
            onClick={() => {
              try {
                apply('Split wall', splitWall(setup, wall, split, crypto.randomUUID()));
              } catch (e) {
                setIssue((e as Error).message);
              }
            }}
          >
            Split wall
          </button>
          <label>
            Adjoining wall
            <select value={mergeId} onChange={(e) => setMergeId(e.target.value)}>
              <option value="">Choose wall</option>
              {setup.walls.map(
                (w, i) =>
                  w.id !== wall.id && (
                    <option key={w.id} value={w.id}>
                      Wall {i + 1}
                    </option>
                  ),
              )}
            </select>
          </label>
          <button
            disabled={!state.walls[mergeId]}
            onClick={() => {
              try {
                apply('Merge walls', mergeWalls(setup, wall, state.walls[mergeId]));
              } catch (e) {
                setIssue((e as Error).message);
              }
            }}
          >
            Merge walls
          </button>
        </div>
      </details>
      <fieldset>
        <legend>Floor size</legend>
        <div className="studio-controls">
          {(['width', 'height'] as const).map((k) => (
            <label key={k}>
              Floor {k} (m)
              <NumberField
                min="4"
                max="30"
                step=".25"
                value={floor[k]}
                onChange={(e) => setFloor({ ...floor, [k]: Number(e.target.value) })}
              />
            </label>
          ))}
          <button
            onClick={() => apply('Resize floor', { dimensions: { ...setup.dimensions, ...floor } })}
          >
            Resize floor
          </button>
        </div>
      </fieldset>
      {building.upperFloors?.map(
        (f, i) =>
          (i === state.activeFloor || i + 1 === state.activeFloor) && (
            <StairEditor
              key={i + JSON.stringify(f.stair)}
              stair={f.stair}
              index={i}
              setup={building}
            />
          ),
      )}
      <Finishes wallId={wall.id} />
      <p role="status">
        {issue ||
          (!nav.valid
            ? 'The entrance is blocked.'
            : nav.disconnected
            ? 'Some floor areas are disconnected.'
            : '')}
      </p>
    </section>
  );
}

function StairEditor({
  stair,
  index,
  setup,
}: {
  stair: Stair;
  index: number;
  setup: GallerySetup;
}) {
  const [draft, setDraft] = useState(stair),
    [message, setMessage] = useState('');
  return (
    <details>
      <summary>
        Stairs from {floorName(index)} to {floorName(index + 1)}
      </summary>
      <div className="studio-controls">
        {(['x', 'z'] as const).map((axis) => (
          <label key={axis}>
            Stair {axis} (m)
            <NumberField
              step=".25"
              min="0"
              value={draft[axis]}
              onChange={(e) => setDraft({ ...draft, [axis]: Number(e.target.value) })}
            />
          </label>
        ))}
        <label>
          Climb direction
          <select
            value={draft.axis}
            onChange={(e) => setDraft({ ...draft, axis: e.target.value as Stair['axis'] })}
          >
            <option value="x">East →</option>
            <option value="z">South ↓</option>
          </select>
        </label>
        <button
          onClick={() => {
            const next = {
              ...setup,
              upperFloors: setup.upperFloors?.map((f, i) =>
                i === index ? { ...f, stair: draft } : f,
              ),
            };
            const issue = buildingIssue(next);
            if (issue) {
              setMessage(issue);
              return;
            }
            const nav = navigation(next);
            if (nav.connected.includes(false)) {
              setMessage('Choose a position reachable from the entrance and both landings.');
              return;
            }
            useStore.getState().edit('Move staircase', { upperFloors: next.upperFloors });
            setMessage('Staircase moved.');
          }}
        >
          Move staircase
        </button>
      </div>
      <p role="status">{message}</p>
    </details>
  );
}
function Finishes({ wallId }: { wallId: string }) {
  const state = useStore();
  const [face, setFace] = useState<'front' | 'back'>('front'),
    [scope, setScope] = useState('wall');
  const [finish, setFinish] = useState<Finish>({ color: '#f4ead8' });
  const lighting = state.lighting ?? moods.neutral;
  const [draft, setDraft] = useState(lighting);
  useEffect(() => setDraft(lighting), [lighting]);
  return (
    <>
      <fieldset>
        <legend>Wall finish</legend>
        <div className="studio-controls">
          <label>
            Apply to
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="wall">Current wall</option>
              <option value="selected">Selected walls in preview</option>
              <option value="all">All walls</option>
            </select>
          </label>
          <label>
            Wall side
            <select value={face} onChange={(e) => setFace(e.target.value as typeof face)}>
              <option value="front">Front</option>
              <option value="back">Back</option>
            </select>
          </label>
          <label>
            Surface
            <select
              value={'textureId' in finish ? finish.textureId : 'solid'}
              onChange={(e) =>
                setFinish(
                  e.target.value === 'solid' ? { color: '#f4ead8' } : { textureId: e.target.value },
                )
              }
            >
              <option value="solid">Solid color</option>
              {Object.entries(wallMaterials).map(([id, m]) => (
                <option key={id} value={id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {'color' in finish && (
            <>
              <label>
                Wall color
                <input
                  type="color"
                  value={finish.color}
                  onChange={(e) => setFinish({ color: e.target.value })}
                />
              </label>
              <ColorTools
                label="Wall color"
                value={finish.color}
                change={(color) => setFinish({ color })}
              />
            </>
          )}
          <button
            disabled={scope === 'selected' && !Object.keys(state.selectedWallIds).length}
            onClick={() =>
              state.edit('Change face finish', {
                walls: Object.values(state.walls).map((w) =>
                  scope === 'all' ||
                  (scope === 'selected' ? state.selectedWallIds[w.id] : w.id === wallId)
                    ? { ...w, [face]: finish }
                    : w,
                ),
              })
            }
          >
            Apply finish
          </button>
        </div>
      </fieldset>
      <fieldset>
        <legend>Lighting</legend>
        <div className="studio-controls">
          <label>
            Mood
            <select
              value={draft.mood}
              onChange={(e) => setDraft({ ...draft, ...moods[e.target.value as Lighting['mood']] })}
            >
              {Object.keys(moods).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            Brightness
            <input
              type="range"
              min=".2"
              max="2"
              step=".05"
              value={draft.brightness}
              onChange={(e) => setDraft({ ...draft, brightness: Number(e.target.value) })}
            />
          </label>
          <label>
            Warmth
            <input
              type="range"
              min="0"
              max="1"
              step=".05"
              value={draft.warmth}
              onChange={(e) => setDraft({ ...draft, warmth: Number(e.target.value) })}
            />
          </label>
          <label>
            Quality
            <select
              value={draft.quality}
              onChange={(e) =>
                setDraft({ ...draft, quality: e.target.value as Lighting['quality'] })
              }
            >
              <option value="standard">Standard · 4 spotlights</option>
              <option value="high">High · shadows and 8 spotlights</option>
            </select>
          </label>
          <button onClick={() => state.edit('Change lighting', { lighting: draft })}>
            Apply lighting
          </button>
        </div>
      </fieldset>
    </>
  );
}
