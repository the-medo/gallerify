import { ReplaceModel } from '../Preview/DecorateMenu.tsx';
import { decorate } from '../../utils/decorating.ts';
import ColorTools from './ColorTools.tsx';
import NumberField from './NumberField.tsx';
import Soundscape from '../Walking/Soundscape.tsx';
import { soundNames, type Sound } from '../../lib/experience.ts';
import { editMember } from '../../utils/arrangeObjects.ts';
import { ceilingHeight, floorsOf } from '../../utils/floors.ts';
import ModelLibrary from './ModelLibrary.tsx';
import { useState, useMemo, useEffect } from 'react';
import {
  collections,
  objectKinds,
  defaultLamp,
  defaults,
  directional,
  isLamp,
  isDisplay,
  holdsModel,
  MAX_LAMPS,
  overhead,
  type Collection,
  type Furnishing,
  type LampSettings,
  type ObjectKind,
} from '../../lib/experience.ts';
import { models } from '../../lib/models.ts';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { decorIssue } from '../../utils/directEditing.ts';
import {
  aimAt,
  aimHeight,
  footprint,
  outline,
  degreesOf,
  maxDrop,
  modelHeight,
  rotationOf,
  suggestPosition,
} from '../../utils/furnishing.ts';
import { navigation } from '../../utils/navigation.ts';
import ExhibitionMap from './ExhibitionMap.tsx';
import ModelShelf, { modelDrag } from './ModelShelf.tsx';
import ModelPreview from './ModelPreview.tsx';
import './objects.css';

const finishes = {
  Ivory: '#eee1c5',
  Clay: '#bb6846',
  Ochre: '#c18c3c',
  Pine: '#43655b',
  Marine: '#3c5777',
  Charcoal: '#353534',
};
const temperatures = {
  Candle: '#ff9944',
  Warm: '#ffd89c',
  Daylight: '#fff4e3',
  Cool: '#c6deff',
  Ice: '#66ccff',
  Rose: '#ff82aa',
};
const categories = Object.keys(collections) as Collection[];
function Palette({
  label,
  palette,
  value,
  change,
}: {
  label: string;
  palette: Record<string, string>;
  value: string;
  change: (color: string) => void;
}) {
  return (
    <>
      <div className="object-palette">
        <label>
          {label}
          <input type="color" value={value} onChange={(e) => change(e.target.value)} />
        </label>
        {Object.entries(palette).map(([name, color]) => (
          <button
            type="button"
            aria-label={name + ' ' + label.toLowerCase()}
            key={name}
            title={name}
            style={{ backgroundColor: color }}
            aria-pressed={value === color}
            onClick={() => change(color)}
          />
        ))}
      </div>
      <ColorTools label={label} value={value} change={change} />
    </>
  );
}
function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  change: (v: number) => void;
}) {
  const [typed, type] = useState<string>();
  return (
    <div className="object-slider">
      {label}
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(+e.target.value)}
      />
      <span>
        <NumberField
          aria-label={label + ' value'}
          min={min}
          max={max}
          step={step}
          value={typed ?? value}
          onBlur={() => type(undefined)}
          onChange={(e) => {
            if (document.activeElement === e.currentTarget) type(e.target.value);
            const v = e.target.valueAsNumber;
            if (Number.isFinite(v)) change(Math.max(min, Math.min(max, v)));
          }}
        />
        {unit}
      </span>
    </div>
  );
}
function DraftMark({
  item,
  height,
  invalid,
}: {
  item: Furnishing;
  height: number;
  invalid: boolean;
}) {
  const lamp = item.lamp;
  const reach = lamp ? height * Math.tan((lamp.tilt * Math.PI) / 180) : 0;
  return (
    <g pointerEvents="none">
      <polygon
        points={outline(item)}
        fill={invalid ? '#ed102d' : '#b7562e'}
        fillOpacity=".42"
        stroke={invalid ? '#a7091d' : '#ad451b'}
        strokeDasharray={invalid ? '.13 .07' : undefined}
        data-invalid={invalid}
        strokeWidth=".065"
      />
      <g
        transform={
          'translate(' +
          item.x +
          ' ' +
          item.z +
          ') rotate(' +
          ((lamp?.yaw ?? 0) - (rotationOf(item) * 180) / Math.PI) +
          ')'
        }
      >
        {lamp && directional(item.kind) && reach > 0.1 && (
          <g
            stroke={invalid ? '#a7091d' : '#ad451b'}
            strokeDasharray={invalid ? '.13 .07' : undefined}
            data-invalid={invalid}
            strokeWidth=".075"
            fill="none"
          >
            <line
              y2={-reach}
              strokeDasharray={
                Math.hypot(height, reach) > lamp.range + 0.145 ? '.15 .12' : undefined
              }
            />
            <circle cy={-reach} r=".2" />
            <circle cy={-reach} r=".04" />
          </g>
        )}
        <circle r=".13" stroke="white" strokeWidth=".052" fill="#ad451b" />
      </g>
    </g>
  );
}
const snap = (x: number) => Math.round(x * 20) / 20;
export default function ObjectEditor({ lamps = false }: { lamps?: boolean }) {
  const s = useStore(),
    floor = s.activeFloor;
  const setup = useMemo(() => gallerySetupFrom(s), [s]);
  const exp = s.experience ?? defaults;
  const items = exp.objects.filter((o) => o.floor === floor && isLamp(o.kind) === lamps);
  const total = exp.objects.filter((o) => isLamp(o.kind)).length;
  const [search, find] = useState('');
  const [category, setCategory] = useState<Collection>(lamps ? 'Lamps' : 'Essentials');
  const [message, setMessage] = useState('');
  const [over, setOver] = useState(false);
  const [aiming, setAiming] = useState(false);
  function fresh(kind: ObjectKind, copy?: Furnishing): Furnishing {
    const base = copy ?? {
      kind,
      rotated: false,
      floor,
      ...(kind === 'fireplace' ? { audio: { kind: 'fire' as const, volume: 0.82, range: 6 } } : {}),
      ...(isLamp(kind) ? { lamp: defaultLamp(kind) } : {}),
    };
    const nav = navigation(setup),
      plan = nav.plans[floor];
    const item = { x: s.width / 2, z: s.height / 2, ...base, id: '' };
    const point = suggestPosition(plan.space, setup, item, [
      plan.entrance,
      ...(nav.flights[floor] ? [nav.flights[floor].bottom] : []),
    ]);
    return { ...item, ...point, ...(copy?.groupId ? { groupId: undefined } : {}) };
  }
  const [item, setItem] = useState(() => fresh(collections[category][0]));
  const { kind, lamp } = item,
    model = models[kind],
    name = model.name.toLowerCase();
  const current = items.find((o) => o.id === item.id);
  useEffect(() => {
    if (current) setItem(current);
    else if (item.id) setItem((prev) => ({ ...prev, id: '' }));
  }, [current, item.id]);
  function select(o: Furnishing) {
    find('');
    setAiming(false);
    setItem(o);
    setCategory(categories.find((k) => collections[k].some((c) => c === o.kind))!);
    setMessage('');
  }
  function change(patch: Partial<Furnishing>) {
    setItem((current) => ({ ...current, ...patch }));
    setMessage('');
  }
  function tune(patch: Partial<LampSettings>) {
    if (lamp) change({ lamp: { ...lamp, ...patch } });
  }
  const place = (piece: Furnishing) =>
    current ? editMember(exp.objects, current, piece) : [...exp.objects, piece];
  const preview = { ...setup, experience: { ...exp, objects: place(item) } };
  function update(label: string, objects: Furnishing[]) {
    s.edit(label, { experience: { ...exp, objects } });
  }
  function apply(draft = item, add = false) {
    const current = !add && items.find((o) => o.id === draft.id);
    const name = models[draft.kind].name.toLowerCase();
    if (!current && exp.objects.length >= 80)
      return setMessage('This exhibition already has 80 objects.');
    if (!current && lamps && total >= MAX_LAMPS)
      return setMessage(
        'This exhibition already has ' + MAX_LAMPS + ' lamps. Remove one to place another.',
      );
    const piece = { ...draft, id: draft.id || crypto.randomUUID() };
    const objects = add ? [...exp.objects, piece] : place(piece);
    const issue = decorIssue(setup, { ...setup, experience: { ...exp, objects } });
    if (issue) {
      if (add) select(draft);
      return setMessage(issue);
    }
    update((current ? 'Edit ' : 'Add ') + name, objects);
    select(piece);
    if (add) setMessage(models[piece.kind].name + ' placed. Drag another model or adjust it here.');
  }
  function switchFloorLights(on: boolean) {
    update(
      on ? 'Turn on floor lamps' : 'Turn off floor lamps',
      exp.objects.map((o) =>
        !o.locked && o.floor === floor && o.lamp ? { ...o, lamp: { ...o.lamp, on } } : o,
      ),
    );
    setMessage('');
  }
  const dims = footprint(item);
  const ceiling = ceilingHeight(floorsOf(setup)[floor]);
  const maxLift = Math.max(
    0,
    Math.floor((ceiling - modelHeight(item) * (item.scale ?? 1)) * 100) / 100,
  );
  const dropLimit = maxDrop(item, ceiling);
  const art = item.artworkId ? s.artworks[item.artworkId] : undefined;
  const height = directional(kind) ? aimHeight(setup, item) : 0;
  const changed = current !== item;
  const [problem, warn] = useState('');
  useEffect(() => {
    warn('');
    if (!changed || current?.locked || (item.kind === 'custom' && !item.modelId)) return;
    const id = window.setTimeout(() => {
      const draft = item.id ? item : { ...item, id: 'draft' };
      const objects = current ? editMember(exp.objects, current, draft) : [...exp.objects, draft];
      warn(decorIssue(setup, { ...setup, experience: { ...exp, objects } }) ?? '');
    }, 160);
    return () => window.clearTimeout(id);
  }, [setup, changed, item, current, exp]);
  const shelf = search.trim()
    ? objectKinds.filter(
        (k) =>
          isLamp(k) === lamps &&
          k !== 'custom' &&
          models[k].name.toLowerCase().includes(search.trim().toLowerCase()),
      )
    : collections[category];
  return (
    <section className="studio-section curate object-editor">
      <div className="object-head">
        {lamps ? (
          <>
            <strong>Fixtures</strong>
            <small>
              {total} of {MAX_LAMPS} in gallery
            </small>
            {items.length > 0 && (
              <button onClick={() => switchFloorLights(!items.some((o) => o.lamp?.on))}>
                {items.some((o) => o.lamp?.on) ? 'All off' : 'All on'} on this floor
              </button>
            )}
          </>
        ) : (
          categories
            .filter((c) => c !== 'Lamps')
            .map((c) => (
              <button
                key={c}
                aria-pressed={c === category}
                onClick={() => select(fresh(collections[c][0]))}
              >
                {c}
              </button>
            ))
        )}
        <input
          type="search"
          aria-label="Find a model"
          placeholder="Find a model…"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <select
          aria-label={lamps ? 'Lamps on this floor' : 'Object'}
          value={current?.id ?? ''}
          onChange={(e) => select(items.find((o) => o.id === e.target.value) ?? fresh(kind))}
        >
          <option value="">New {name}</option>
          {items.map((o, i) => (
            <option key={o.id} value={o.id}>
              {i + 1} · {o.name ?? models[o.kind].name}
              {o.lamp && !o.lamp.on ? ' (off)' : ''}
            </option>
          ))}
        </select>
        {current && (
          <ReplaceModel
            item={current}
            disabled={changed}
            replace={(kind) => {
              const action = { type: 'replace' as const, kind };
              const result = decorate(setup, s.walls, current.id, action);
              if (typeof result === 'string') return setMessage(result);
              s.edit('Replace furniture', result.change, action);
              select(useStore.getState().experience!.objects.find((o) => o.id === current.id)!);
              setMessage('Model replaced in place.');
            }}
          />
        )}
      </div>
      {!shelf.length && <small>No matches. Try another name.</small>}
      {(category !== 'My models' || !!search.trim()) && (
        <ModelShelf
          entries={shelf.map((kind) => ({ kind, name: models[kind].name }))}
          selected={kind}
          choose={(e) => select(fresh(e.kind))}
        />
      )}
      <div className="object-workspace">
        <div className="object-stage">
          <ModelPreview setup={preview} item={item} />
          <div
            className={over ? 'model-drop' : ''}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(modelDrag)) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setOver(true);
              }
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              const id = e.dataTransfer.getData(modelDrag);
              const svg = e.currentTarget.querySelector('svg');
              if (!svg || !id) return;
              const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                svg.getScreenCTM()!.inverse(),
              );
              if (pt.x < 0 || pt.y < 0 || pt.x > s.width || pt.y > s.height)
                return setMessage('Drop the model inside the floor plan.');
              const custom = category === 'My models' && /^[a-f0-9-]{36}$/.test(id);
              const k = custom ? 'custom' : shelf.find((k) => k === id);
              if (!k || (k === 'custom' && !custom)) return;
              apply(
                { ...fresh(k), modelId: custom ? id : undefined, x: snap(pt.x), z: snap(pt.y) },
                true,
              );
            }}
          >
            <ExhibitionMap
              setup={setup}
              floor={floor}
              label={aiming ? 'Aim on plan' : 'Position on plan'}
              selected={item.id}
              onPoint={(p) => {
                if (aiming) {
                  tune(aimAt(item, height, p));
                  setAiming(false);
                } else change({ x: snap(p.x), z: snap(p.z) });
              }}
              onObject={
                aiming
                  ? undefined
                  : (id) => {
                      const target = items.find((o) => o.id === id);
                      if (target) select(target);
                    }
              }
              showObjects={lamps ? 'lamps' : 'decor'}
            >
              <DraftMark item={item} height={height} invalid={!!problem} />
            </ExhibitionMap>
            {problem && message !== problem && (
              <p className="plan-error" role="alert">
                {problem}
              </p>
            )}
            <div className="plan-hint">
              {directional(kind) && (
                <button
                  title="Choose a point on the plan to aim this fixture"
                  aria-pressed={aiming}
                  onClick={() => setAiming(!aiming)}
                >
                  {aiming ? 'Cancel aim' : 'Aim on plan'}
                </button>
              )}
              <small>
                {aiming
                  ? 'Tap a target at artwork height (1.5 m).'
                  : directional(kind)
                  ? 'Tap to move. A dotted line means the target is out of range.'
                  : 'Drag a thumbnail here to place it, or tap the plan to position the preview.'}
              </small>
            </div>
          </div>
        </div>
        <div className="object-settings">
          <div className="object-title">
            <h3>{model.name}</h3>
            {lamp && (
              <label>
                <input
                  type="checkbox"
                  checked={lamp.on}
                  onChange={(e) => tune({ on: e.target.checked })}
                />{' '}
                Power
              </label>
            )}
            <small>
              {overhead(kind)
                ? 'Ceiling'
                : lamp
                ? 'Floor'
                : dims.width.toFixed(2) + ' × ' + dims.depth.toFixed(2) + ' m'}
            </small>
          </div>
          <details className="source-audio" open={!!item.audio}>
            <summary>Spatial audio{item.audio ? ' · ' + soundNames[item.audio.kind] : ''}</summary>
            <label>
              Object sound
              <select
                value={item.audio?.kind ?? 'quiet'}
                onChange={(e) =>
                  change({
                    audio:
                      e.target.value === 'quiet'
                        ? undefined
                        : { range: 6, volume: 0.7, ...item.audio, kind: e.target.value as Sound },
                  })
                }
              >
                {Object.entries(soundNames).map(([v, n]) => (
                  <option value={v} key={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {item.audio && (
              <>
                <Slider
                  label="Sound radius"
                  value={item.audio.range}
                  min={1}
                  max={18}
                  unit=" m"
                  change={(range) => change({ audio: { ...item.audio!, range } })}
                />
                <Slider
                  label="Sound level"
                  value={Math.round(100 * item.audio.volume)}
                  min={0}
                  max={100}
                  unit="%"
                  change={(v) => change({ audio: { ...item.audio!, volume: v / 100 } })}
                />
                <Soundscape preview kind={item.audio.kind} volume={item.audio.volume} />
              </>
            )}
          </details>
          {isDisplay(kind) && (
            <label className="display-choice">
              {art && (
                <img
                  alt=""
                  src={'/api/artworks/' + art.id + '/media/' + art.mediaVersion + '/thumbnail'}
                />
              )}
              <span>
                Display artwork
                <select
                  value={item.artworkId ?? ''}
                  onChange={(e) =>
                    change({ artworkId: e.target.value || undefined, modelId: undefined })
                  }
                >
                  <option value="">No library artwork</option>
                  {Object.values(s.artworks).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          )}
          {holdsModel(kind) && (
            <ModelLibrary
              key={item.id + kind}
              selected={item.modelId}
              onChoose={(id) => change({ modelId: id, artworkId: undefined })}
            />
          )}
          {item.groupId && (
            <small>Moving or rotating this piece moves its group. Use Arrange to ungroup.</small>
          )}
          <div className="studio-controls object-position">
            {(['x', 'z'] as const).map((axis) => (
              <label key={axis}>
                {axis.toUpperCase()} (m)
                <NumberField
                  step=".05"
                  min="0"
                  max={axis === 'x' ? s.width : s.height}
                  value={item[axis]}
                  onChange={(e) => change({ [axis]: Number(e.target.value) })}
                />
              </label>
            ))}
            <button
              onClick={() => {
                const turn = {
                  angle: (degreesOf(item) + 90) % 360,
                  rotated: !item.rotated,
                  flipped: item.rotated ? !item.flipped : !!item.flipped,
                };
                // Rotate a saved piece immediately. Keep any other pending edits in preview.
                if (current === item) apply({ ...item, ...turn });
                else change(turn);
              }}
            >
              Rotate 90°
            </button>
          </div>
          <Slider
            label="Rotation"
            min={0}
            max={359}
            unit="°"
            value={degreesOf(item)}
            change={(angle) => change({ angle })}
          />
          {kind !== 'column' && !overhead(kind) && (
            <Slider
              label="Lift"
              min={0}
              max={maxLift}
              step={0.01}
              unit=" m"
              value={item.lift ?? 0}
              change={(lift) => change({ lift })}
            />
          )}
          {lamp && overhead(kind) && (
            <Slider
              label="Drop"
              min={0}
              max={dropLimit}
              step={0.01}
              unit=" m"
              value={lamp.drop ?? 0}
              change={(drop) => tune({ drop })}
            />
          )}
          {!lamp && kind !== 'column' && (
            <Slider
              label="Scale"
              value={Math.round(100 * (item.scale ?? 1))}
              min={20}
              max={Math.max(
                20,
                Math.min(400, Math.floor(((ceiling - (item.lift ?? 0)) * 100) / modelHeight(item))),
              )}
              unit="%"
              change={(v) => change({ scale: v / 100 })}
            />
          )}
          {!lamp && (
            <Slider
              label="Glow"
              min={0}
              max={3}
              step={0.1}
              value={item.glow ?? 0}
              change={(glow) => change({ glow })}
            />
          )}
          {kind !== 'custom' && (
            <Palette
              label="Finish"
              palette={{ Original: model.finish, ...finishes }}
              value={item.finish ?? model.finish}
              change={(c) => change({ finish: c === model.finish ? undefined : c })}
            />
          )}
          {lamp && (
            <>
              <label className="lamp-shadow">
                <input
                  type="checkbox"
                  checked={lamp.shadows !== false}
                  onChange={(e) => tune({ shadows: e.target.checked })}
                />{' '}
                Cast shadows · block light at walls
              </label>
              <Palette
                label="Light color"
                palette={temperatures}
                value={lamp.color}
                change={(color) => tune({ color })}
              />
              <Slider
                label="Brightness"
                min={0}
                max={20}
                step={0.5}
                value={lamp.power}
                change={(power) => tune({ power })}
              />
              <Slider
                label="Range"
                min={1}
                max={10}
                step={0.5}
                unit=" m"
                value={lamp.range}
                change={(range) => tune({ range })}
              />
              {directional(kind) && (
                <>
                  <Slider
                    label="Beam angle"
                    min={8}
                    max={65}
                    unit="°"
                    value={lamp.beam}
                    change={(beam) => tune({ beam })}
                  />
                  <Slider
                    label="Direction"
                    min={0}
                    max={360}
                    unit="°"
                    value={lamp.yaw}
                    change={(yaw) => tune({ yaw })}
                  />
                  <Slider
                    label="Tilt"
                    min={0}
                    max={80}
                    unit="°"
                    value={lamp.tilt}
                    change={(tilt) => tune({ tilt })}
                  />
                </>
              )}
            </>
          )}
          {current?.locked && <small>Locked. Unlock this piece in Layers to edit it.</small>}
          <div className="object-actions">
            {current && changed && (
              <button title="Discard pending adjustments" onClick={() => select(current)}>
                Reset preview
              </button>
            )}
            <button
              disabled={!!current?.locked || !changed || (kind === 'custom' && !item.modelId)}
              title="Commit the preview as one undoable change"
              onClick={() => apply()}
            >
              {current ? 'Apply changes' : 'Place ' + name}
            </button>
            {current && (
              <>
                <button
                  onClick={() => select(fresh(kind, { ...item, locked: false, hidden: false }))}
                >
                  Add another
                </button>
                <button
                  disabled={!!current.locked}
                  onClick={() => {
                    update(
                      'Remove ' + name,
                      exp.objects.filter((o) => o !== current),
                    );
                    select({ ...item, id: '' });
                  }}
                >
                  Remove {name}
                </button>
              </>
            )}
          </div>
          {message && <p role="status">{message}</p>}
        </div>
      </div>
      {lamps && (
        <small>
          Use Lighting to change the sky or room brightness. Ceiling fixtures hang at wall height
          even in open galleries.
        </small>
      )}
    </section>
  );
}
