import ColorTools from './ColorTools.tsx';
import NumberField from './NumberField.tsx';
import { useEffect, useMemo, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { defaults } from '../../lib/experience.ts';
import {
  schemes,
  floors,
  trims,
  rugPatterns,
  type Rug,
  type FinishScheme,
} from '../../lib/interiors.ts';
import { hasArchitecture, roofStyles, type Rooflight } from '../../utils/architecture.ts';
import { contains, inRoom } from '../../utils/floors.ts';
import { buildingIssue } from '../../utils/building.ts';
import { rugCorners, styleInRoom } from '../../utils/interiors.ts';
import type { WalkPosition } from '../../utils/walking.ts';
import { useFloorRooms } from './useFloorRooms.ts';
import ExhibitionMap from './ExhibitionMap.tsx';
import InteriorPreview from './InteriorPreview.tsx';
import './interiors.css';

const modes = ['Room finishes', 'Rugs', 'Rooflights'] as const;
export type InteriorMode = (typeof modes)[number];
const round = (n: number) => Math.round(n * 100) / 100;
function ColorField({
  name,
  value,
  onChange,
}: {
  name: string;
  value: string;
  onChange: (color: string) => void;
}) {
  return (
    <div>
      <label className="finish-chip">
        <input
          aria-label={name}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {name}
      </label>
      <ColorTools label={name} change={onChange} value={value} />
    </div>
  );
}
function number(name: string, value: number, set: (n: number) => void, step = 0.05) {
  return (
    <label>
      {name}
      <NumberField step={step} value={value} onChange={(e) => set(+e.target.value)} />
    </label>
  );
}
function updateItem<T extends { id: string }>(all: T[], draft: T, remove: boolean) {
  if (remove) return all.filter((r) => r.id !== draft.id);
  return all.some((r) => r.id === draft.id)
    ? all.map((r) => (r.id === draft.id ? draft : r))
    : [...all, draft];
}
function useItem<T extends { id: string }>(items: T[], initial: T) {
  const [item, setItem] = useState(() => items[0] ?? initial);
  const current = items.find((r) => r.id === item.id);
  useEffect(() => {
    if (current) setItem(current);
  }, [current]);
  return {
    item,
    current,
    select: (id: string) => setItem(items.find((r) => r.id === id) ?? initial),
    setItem,
  };
}
function styleFields(style: FinishScheme) {
  const { paint, panel, accent, trim, rail, paving, keepWalls } = style;
  return { paint, panel, accent, trim, rail, paving, keepWalls };
}
export default function InteriorsEditor({
  mode,
  choose,
}: {
  mode: InteriorMode;
  choose: (mode: InteriorMode) => void;
}) {
  const s = useStore(),
    floor = s.activeFloor;
  const setup = useMemo(() => gallerySetupFrom(s), [s]);
  const rooms = useFloorRooms();
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      rooms.findIndex((r) => inRoom(r, { x: s.width / 2, z: s.height / 2 })),
    ),
  );
  const room = rooms[index] ?? rooms[0];
  const exp = s.experience ?? defaults;
  const architecture = s.architecture ?? { curves: [], courtyards: [] };
  const existing = styleInRoom(exp.interiors, floor, room);
  const [style, setStyle] = useState<FinishScheme>(() =>
    styleFields(existing ?? schemes['Sage salon']),
  );
  const [all, setAll] = useState(false);
  // Undo, redo and removal should display the restored scene until the next edit.
  const [feedback, setFeedback] = useState({ past: s.past, message: '' });
  const message = feedback.past === s.past ? feedback.message : '';
  const showDraft = feedback.past === s.past && !message;
  function notify(message: string) {
    setFeedback({ past: useStore.getState().past, message });
  }
  useEffect(() => {
    setStyle(styleFields(existing ?? schemes['Sage salon']));
  }, [existing, index]);
  const sizes = room.areas.find((r) => contains(r, room.label))!;
  const width = round(Math.min(2.7, Math.max(0.6, sizes.width - 0.8))),
    depth = round(Math.min(3.6, Math.max(0.6, sizes.depth - 0.8)));
  const rugs = (exp.rugs ?? []).filter((r) => r.floor === floor);
  const lights = (architecture.rooflights ?? []).filter((r) => r.floor === floor);
  const rugEdit = useItem<Rug>(rugs, {
    id: '',
    floor,
    ...room.label,
    width,
    depth,
    angle: 0,
    color: '#9e412d',
    thread: '#f1d491',
    pattern: 'medallion',
  });
  const roofEdit = useItem<Rooflight>(lights, {
    id: '',
    floor,
    x: round(room.label.x - width / 2),
    z: round(room.label.z - depth / 2),
    width,
    depth,
    style: 'vault',
    frame: '#44372b',
    bays: 5,
  });
  const rug = rugEdit.item,
    light = roofEdit.item;
  const finish = mode === 'Room finishes',
    carpet = mode === 'Rugs';
  const active = carpet ? rugEdit : roofEdit;
  const editing = finish ? !!existing : !!active.current;
  const onTop = floor === (s.upperFloors?.length ?? 0);
  const unplaced = mode === 'Rooflights' && !onTop;
  const focus = finish
    ? room.label
    : carpet
    ? { x: rug.x, z: rug.z }
    : { x: round(light.x + light.width / 2), z: round(light.z + light.depth / 2) };
  const patch = (remove = false, uid = '') => {
    if (finish) {
      const other = (exp.interiors ?? []).filter(
        (r) => r.floor !== floor || (!all && !inRoom(room, r)),
      );
      const interiors = remove
        ? other
        : [
            ...other,
            ...(all ? rooms : [room]).map((r) => ({ ...styleFields(style), ...r.label, floor })),
          ];
      return { experience: { ...exp, interiors: interiors.length ? interiors : undefined } };
    }
    if (carpet) {
      const rugs = updateItem(exp.rugs ?? [], { ...rug, id: uid || rug.id }, remove);
      return { experience: { ...exp, rugs: rugs.length ? rugs : undefined } };
    }
    const rooflights = updateItem(
      architecture.rooflights ?? [],
      { ...light, id: uid || light.id },
      remove,
    );
    const next = { ...architecture, rooflights: rooflights.length ? rooflights : undefined };
    return { architecture: hasArchitecture(next) ? next : undefined };
  };
  const draft = { ...setup, ...patch() };
  const issue = buildingIssue(draft);
  function save(remove = false) {
    const id = finish ? '' : active.item.id || crypto.randomUUID();
    const changes = patch(remove, id);
    const name = finish ? (all ? 'floor finishes' : 'room finishes') : carpet ? 'rug' : 'rooflight';
    const action = remove ? 'Remove ' : finish ? 'Apply ' : editing ? 'Update ' : 'Add ';
    s.edit(action + name, changes);
    if (!finish) {
      if (remove) active.select((carpet ? rugs : lights).find((r) => r.id !== id)?.id ?? '');
      else if (carpet) rugEdit.setItem({ ...rug, id });
      else roofEdit.setItem({ ...light, id });
    }
    if (remove && finish) setStyle(schemes['Sage salon']);
    notify(
      remove
        ? 'Removed. Use Undo to restore.'
        : finish
        ? 'Finishes applied.'
        : carpet
        ? 'Rug placed.'
        : 'Rooflight placed.',
    );
  }
  function changeStyle(p: Partial<FinishScheme>) {
    setStyle({ ...style, ...p });
    notify('');
  }
  function changeRug(p: Partial<Rug>) {
    rugEdit.setItem({ ...rug, ...p });
    notify('');
  }
  function changeLight(p: Partial<Rooflight>) {
    roofEdit.setItem({ ...light, ...p });
    notify('');
  }
  function point(p: WalkPosition) {
    notify('');
    const x = Math.round(p.x * 20) / 20,
      z = Math.round(p.z * 20) / 20;
    if (finish)
      setIndex(
        Math.max(
          0,
          rooms.findIndex((r) => inRoom(r, p)),
        ),
      );
    else if (carpet) changeRug({ x, z });
    else changeLight({ x: round(x - light.width / 2), z: round(z - light.depth / 2) });
  }
  function another() {
    const a = active.item;
    const offsets = [
      [a.width + 0.25, 0],
      [-a.width - 0.25, 0],
      [0, a.depth + 0.25],
      [0, -a.depth - 0.25],
    ];
    const spot = offsets
      .map(([x, z]) => ({ id: '', x: round(a.x + x), z: round(a.z + z) }))
      .find(
        (p) =>
          !buildingIssue(
            carpet
              ? { ...setup, experience: { ...exp, rugs: [...(exp.rugs ?? []), { ...rug, ...p }] } }
              : {
                  ...setup,
                  architecture: {
                    ...architecture,
                    rooflights: [...(architecture.rooflights ?? []), { ...light, ...p }],
                  },
                },
          ),
      );
    if (carpet) changeRug(spot ?? { id: '' });
    else changeLight(spot ?? { id: '' });
  }
  return (
    <section className="studio-section interiors">
      <div className="studio-controls finish-modes">
        {modes.map((m) => (
          <button
            key={m}
            aria-pressed={m === mode}
            onClick={() => {
              choose(m);
              notify('');
            }}
          >
            {m}
            {m !== 'Room finishes' && (
              <span aria-hidden="true">{m === 'Rugs' ? rugs.length : lights.length}</span>
            )}
          </button>
        ))}
        {!finish && editing && <button onClick={another}>Add another</button>}
      </div>
      <div className="interior-grid">
        <div className="interior-scenes">
          <InteriorPreview
            preview={issue || !showDraft ? setup : draft}
            bounds={rooms
              .flatMap((r) => r.areas)
              .find((a) => contains(a, issue ? room.label : focus))}
            original={setup}
            floor={floor}
            focus={issue ? room.label : focus}
            initial={finish ? 'Inside' : carpet ? 'Above' : 'Ceiling'}
          />
          <div className="interior-plan">
            <ExhibitionMap
              setup={setup}
              floor={floor}
              room={finish && !all ? rooms.indexOf(room) : undefined}
              label="Interior plan"
              onPoint={point}
            >
              {!finish && !unplaced && (showDraft || editing) && (
                <g
                  fill="#cc8746"
                  fillOpacity=".29"
                  pointerEvents="none"
                  stroke={issue ? '#ad3525' : '#b95426'}
                  strokeWidth=".065"
                  strokeDasharray=".16 .075"
                >
                  {carpet ? (
                    <polygon
                      points={rugCorners(rug)
                        .map((p) => p.x + ',' + p.z)
                        .join(' ')}
                    />
                  ) : (
                    <rect
                      x={light.x}
                      y={light.z}
                      width={Math.max(0, light.width)}
                      height={Math.max(0, light.depth)}
                    />
                  )}
                  <circle
                    cx={focus.x}
                    cy={focus.z}
                    r=".1"
                    strokeDasharray="none"
                    fill="#fff"
                    fillOpacity={1}
                  />
                </g>
              )}
            </ExhibitionMap>
            <div>
              <strong>{finish ? 'Choose a room' : 'Position on plan'}</strong>
              <p>
                {finish
                  ? 'Select a room on the plan or use the room list.'
                  : carpet
                  ? 'Tap to set the rug center. Furniture can stand on top.'
                  : 'Tap to center the opening. Use Lighting to adjust the sun.'}
              </p>
            </div>
          </div>
        </div>
        <div className="interior-form">
          {finish ? (
            <>
              <label>
                Room
                <select
                  value={rooms.indexOf(room)}
                  onChange={(e) => {
                    setIndex(+e.target.value);
                    notify('');
                  }}
                >
                  {rooms.map((r, i) => (
                    <option key={i} value={i}>
                      {exp.chapters.find((c) => c.floor === floor && inRoom(r, c))?.name ||
                        'Room ' + (i + 1)}{' '}
                      · {round(r.areas.reduce((n, a) => n + a.width * a.depth, 0))} m²
                    </option>
                  ))}
                </select>
              </label>
              <div className="scheme-cards">
                {Object.entries(schemes).map(([name, value]) => (
                  <button
                    key={name}
                    onClick={() => changeStyle({ ...value, keepWalls: false })}
                    aria-pressed={
                      Object.keys(value).every(
                        (k) => style[k as keyof FinishScheme] === value[k as keyof FinishScheme],
                      ) && !style.keepWalls
                    }
                  >
                    <span
                      style={{
                        background:
                          'linear-gradient(' +
                          value.paint +
                          ' 0 57%,' +
                          value.accent +
                          ' 57% 63%,' +
                          value.panel +
                          ' 63% 100%)',
                      }}
                    />
                    {name}
                  </button>
                ))}
              </div>
              <div className="finish-fields">
                <label>
                  Wall detail
                  <select
                    value={style.trim}
                    onChange={(e) => changeStyle({ trim: e.target.value as FinishScheme['trim'] })}
                  >
                    {Object.entries(trims).map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Floor pattern
                  <select
                    value={style.paving}
                    onChange={(e) =>
                      changeStyle({ paving: e.target.value as FinishScheme['paving'] })
                    }
                  >
                    {Object.entries(floors).map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="finish-colors">
                {!style.keepWalls && (
                  <ColorField
                    name="Walls"
                    value={style.paint}
                    onChange={(paint) => changeStyle({ paint })}
                  />
                )}
                {style.trim !== 'none' && (
                  <>
                    <ColorField
                      name="Trim"
                      value={style.panel}
                      onChange={(panel) => changeStyle({ panel })}
                    />
                    <ColorField
                      name="Inlay"
                      value={style.accent}
                      onChange={(accent) => changeStyle({ accent })}
                    />
                  </>
                )}
              </div>
              {(style.trim === 'panels' || style.trim === 'fluted') && (
                <label className="rail-height">
                  Rail height
                  <input
                    aria-label="Rail height"
                    type="range"
                    min={0.35}
                    max={1.25}
                    step={0.01}
                    value={style.rail}
                    onChange={(e) => changeStyle({ rail: +e.target.value })}
                  />
                  <output>{style.rail} m</output>
                </label>
              )}
              <label className="finish-check">
                <input
                  type="checkbox"
                  checked={!!style.keepWalls}
                  onChange={(e) => changeStyle({ keepWalls: e.target.checked })}
                />
                Keep original wall surfaces
              </label>
              {rooms.length > 1 && (
                <label className="finish-check">
                  <input
                    type="checkbox"
                    checked={all}
                    onChange={(e) => {
                      setAll(e.target.checked);
                      notify('');
                    }}
                  />
                  Apply to all {rooms.length} rooms on this floor
                </label>
              )}
              <small>
                Accent faces and windows stay in place. Drag the preview to look around.
              </small>
            </>
          ) : unplaced ? (
            <>
              <h3>Rooflights</h3>
              <p>Choose the top floor to add a glazed roof opening.</p>
              <button onClick={() => s.switchFloor(s.upperFloors!.length)}>Edit top floor</button>
            </>
          ) : (
            <>
              <label>
                {carpet ? 'Rug' : 'Rooflight'}
                <select
                  value={editing ? active.item.id : ''}
                  onChange={(e) => {
                    active.select(e.target.value);
                    notify('');
                  }}
                >
                  <option value="">{carpet ? 'New rug' : 'New rooflight'}</option>
                  {(carpet ? rugs : lights).map((r, i) => (
                    <option key={r.id} value={r.id}>
                      {i + 1} · {'pattern' in r ? rugPatterns[r.pattern] : roofStyles[r.style]} ·{' '}
                      {r.width} × {r.depth} m
                    </option>
                  ))}
                </select>
              </label>
              {carpet ? (
                <>
                  <div className="finish-fields">
                    {number('Center X (m)', rug.x, (x) => changeRug({ x }))}
                    {number('Center Z (m)', rug.z, (z) => changeRug({ z }))}
                    {number('Width (m)', rug.width, (width) => changeRug({ width }))}
                    {number('Depth (m)', rug.depth, (depth) => changeRug({ depth }))}
                  </div>
                  <label className="rail-height">
                    Rotation
                    <input
                      aria-label="Rotation"
                      type="range"
                      min={0}
                      max={359}
                      step={1}
                      value={rug.angle}
                      onChange={(e) => changeRug({ angle: +e.target.value })}
                    />
                    <output>{rug.angle}°</output>
                  </label>
                  <label>
                    Weave
                    <select
                      value={rug.pattern}
                      onChange={(e) => changeRug({ pattern: e.target.value as Rug['pattern'] })}
                    >
                      {Object.entries(rugPatterns).map(([v, n]) => (
                        <option key={v} value={v}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="finish-colors">
                    <ColorField
                      name="Ground"
                      value={rug.color}
                      onChange={(color) => changeRug({ color })}
                    />
                    <ColorField
                      name="Thread"
                      value={rug.thread}
                      onChange={(thread) => changeRug({ thread })}
                    />
                    <button onClick={() => changeRug({ color: rug.thread, thread: rug.color })}>
                      Swap colors
                    </button>
                  </div>
                  <small>Tap a color to choose a new shade. Rugs stay walkable in Play.</small>
                </>
              ) : (
                <>
                  <label>
                    Roof profile
                    <select
                      value={light.style}
                      onChange={(e) => changeLight({ style: e.target.value as Rooflight['style'] })}
                    >
                      {Object.entries(roofStyles).map(([v, n]) => (
                        <option key={v} value={v}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="finish-fields">
                    {number('Left (m)', light.x, (x) => changeLight({ x }))}
                    {number('Top (m)', light.z, (z) => changeLight({ z }))}
                    {number('Width (m)', light.width, (width) => changeLight({ width }))}
                    {number('Depth (m)', light.depth, (depth) => changeLight({ depth }))}
                  </div>
                  <label className="rail-height">
                    Bays
                    <input
                      aria-label="Bays"
                      type="range"
                      min={1}
                      max={12}
                      step={1}
                      value={light.bays}
                      onChange={(e) => changeLight({ bays: +e.target.value })}
                    />
                    <output>{light.bays}</output>
                  </label>
                  <div className="finish-colors">
                    <ColorField
                      name="Frame"
                      value={light.frame}
                      onChange={(frame) => changeLight({ frame })}
                    />
                    {Object.entries({
                      Bronze: '#44372b',
                      Brass: '#be9250',
                      White: '#efe8d8',
                      Steel: '#394859',
                    }).map(([name, frame]) => (
                      <button
                        className="frame-tone"
                        key={name}
                        title={name}
                        aria-label={name + ' frame'}
                        aria-pressed={light.frame === frame}
                        style={{ background: frame }}
                        onClick={() => changeLight({ frame })}
                      />
                    ))}
                  </div>
                  <small>
                    Daylight passes through the glass. The rest of the roof closes around each
                    opening, even with an open ceiling.
                  </small>
                </>
              )}
            </>
          )}
          {!unplaced && (
            <div className="studio-controls finish-actions">
              <button disabled={!!issue} onClick={() => save()}>
                {finish
                  ? all
                    ? 'Apply to floor'
                    : 'Apply to room'
                  : (editing ? 'Update ' : 'Add ') + (carpet ? 'rug' : 'rooflight')}
              </button>
              {(finish
                ? all
                  ? exp.interiors?.some((r) => r.floor === floor)
                  : existing
                : editing) && (
                <button onClick={() => save(true)}>
                  {finish
                    ? all
                      ? 'Reset floor'
                      : 'Reset room'
                    : carpet
                    ? 'Remove rug'
                    : 'Remove rooflight'}
                </button>
              )}
            </div>
          )}
          {issue && !unplaced && !message ? (
            <p role="alert">{issue}</p>
          ) : (
            message && <p role="status">{message}</p>
          )}
        </div>
      </div>
    </section>
  );
}
