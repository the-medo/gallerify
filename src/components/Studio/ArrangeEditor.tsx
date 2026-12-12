import NumberField from './NumberField.tsx';
import { isTyping } from './shortcuts.ts';
import { useEffect, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { defaults, MAX_LAMPS, type Furnishing } from '../../lib/experience.ts';
import { models } from '../../lib/models.ts';
import {
  adjust,
  align,
  centre,
  clean,
  copies,
  replace,
  unchanged,
  type Alignment,
} from '../../utils/arrangeObjects.ts';
import { outline } from '../../utils/furnishing.ts';
import { transformSelection, type Decoration } from '../../utils/decorating.ts';
import { decorIssue } from '../../utils/directEditing.ts';
import ExhibitionMap from './ExhibitionMap.tsx';
import './arrange.css';

const modes: Alignment[] = [
  'Left',
  'Center X',
  'Right',
  'Back',
  'Center Z',
  'Front',
  'Space X',
  'Space Z',
];
export default function ArrangeEditor() {
  const s = useStore(),
    setup = gallerySetupFrom(s),
    exp = s.experience ?? defaults;
  const items = exp.objects.filter(
    (o) =>
      o.floor === s.activeFloor &&
      !o.hidden &&
      !o.locked &&
      (!o.groupId || !exp.objects.some((m) => m.groupId === o.groupId && m.locked)),
  );
  const [ids, setIds] = useState<string[]>([]),
    [message, notify] = useState('');
  const [delta, change] = useState(unchanged),
    [mode, setMode] = useState<Alignment>(),
    [copy, duplicate] = useState(false),
    [snap, setSnap] = useState(true);
  const selected = items.filter((o) => ids.includes(o.id));
  const groups = [...new Set(items.flatMap((o) => (o.groupId ? [o.groupId] : [])))];
  const all = selected.length === items.length,
    hasGroup = selected.some((o) => o.groupId);
  const [tool, choose] = useState('v'),
    [focused, frame] = useState(false);
  function reset(next: string[]) {
    choose('v');
    if (!next.length) frame(false);
    setIds(next);
    change(unchanged);
    duplicate(false);
    setMode(undefined);
    notify('');
  }
  function toggle(id: string) {
    const member = items.find((o) => o.id === id);
    if (!member) return notify('Unlock this piece or its group in Layers before arranging it.');
    const matches = member.groupId
      ? items.filter((o) => o.groupId === member.groupId).map((o) => o.id)
      : [id];
    reset(ids.includes(id) ? ids.filter((i) => !matches.includes(i)) : [...ids, ...matches]);
  }
  const adjusted = selected.length
    ? adjust(mode && selected.length > 1 ? align(selected, mode) : selected, delta)
    : [];
  const at = adjusted.length ? centre(adjusted) : null;
  const pending = !!mode || copy || delta !== unchanged;
  const other = items.filter((o) => !ids.includes(o.id) || copy);
  const guides = {
    x: [s.width / 2, ...other.map((o) => o.x)],
    z: [s.height / 2, ...other.map((o) => o.z)],
  };
  function move(p: { x: number; z: number }) {
    if (!at) return;
    const coord = (axis: 'x' | 'z') => {
      let n = p[axis];
      if (snap) {
        const nearest = guides[axis].sort((a, b) => Math.abs(a - n) - Math.abs(b - n))[0];
        n = Math.abs(n - nearest) < 0.16 ? nearest : Math.round(n * 20) / 20;
      }
      return clean(delta[axis] + n - at![axis]);
    };
    change({ ...delta, x: coord('x'), z: coord('z') });
    notify('');
  }
  function save(label: string, objects: Furnishing[], active = ids, action?: Decoration) {
    if (delta.scale <= 0) return notify('Choose a positive scale.');
    if (objects.length > 80 || objects.filter((o) => o.lamp).length > MAX_LAMPS)
      return notify('Keep the gallery within 80 objects and 12 lamps.');
    if (
      objects.some(
        (o) =>
          (o.scale ?? 1) < 0.2 ||
          (o.scale ?? 1) > 4 ||
          (o.lift ?? 0) < 0 ||
          (o.lamp?.drop ?? 0) < 0,
      )
    )
      return notify(
        'Keep pieces above the floor, fixtures below the ceiling and scales within 20–400%.',
      );
    const experience = { ...exp, objects };
    const issue = decorIssue(setup, { ...setup, experience });
    if (issue) return notify(issue);
    s.edit(label, { experience }, action);
    reset(active);
  }
  const last = s.lastDecoration;
  const previous =
    last?.type === 'arrange'
      ? last
      : last?.type === 'item'
      ? { type: 'arrange' as const, delta: { ...unchanged, x: last.x, z: last.z }, copy: last.copy }
      : undefined;
  function apply(
    action: Extract<Decoration, { type: 'arrange' }> = { type: 'arrange', delta, mode, copy },
  ) {
    const next = transformSelection(selected, action);
    if (typeof next === 'string') return notify(next);
    if (action.copy) {
      const duplicates = copies(next);
      save(
        'Duplicate selection',
        [...exp.objects, ...duplicates],
        duplicates.map((o) => o.id),
        action,
      );
    } else save('Arrange selection', replace(exp.objects, next), ids, action);
  }
  function group(merge: boolean) {
    const groupId = merge ? crypto.randomUUID() : undefined;
    save(
      merge ? 'Group objects' : 'Ungroup objects',
      replace(
        exp.objects,
        selected.map((o) => ({ ...o, groupId })),
      ),
    );
  }
  function startCopy() {
    if (!at || pending) return;
    duplicate(true);
    choose('g');
    change({ ...unchanged, x: clean(at.right - at.left + 0.25) });
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (isTyping(e) || document.querySelector('.command-dialog[open]')) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (!['d', 'g'].includes(k)) return;
        e.preventDefault();
        if (e.repeat || pending) return;
        if (k === 'd') startCopy();
        else if (selected.length > 1) group(true);
        return;
      }
      if (!at) return;
      if (k === 'escape' && (pending || tool !== 'v' || focused)) {
        if (!pending && tool === 'v') frame(false);
        else reset(ids);
      } else if (k === 'f' && !e.repeat) frame(!focused);
      else if (k === 'delete' && !pending && !e.repeat)
        save(
          'Delete selection',
          exp.objects.filter((o) => !selected.includes(o)),
          [],
        );
      else if (k === 'r' && e.shiftKey) {
        if (previous && !pending && !e.repeat) apply(previous);
      } else if (['g', 'r', 's', 'v'].includes(k)) choose(k);
      else if (k === 'enter' && pending) apply();
      else if (tool !== 'v' && ['arrowup', 'arrowright', 'arrowdown', 'arrowleft'].includes(k)) {
        const sign = (k === 'arrowright' || k === 'arrowup' ? 1 : -1) * (e.shiftKey ? 10 : 1);
        const field =
          tool === 'r'
            ? 'turn'
            : tool === 's'
            ? 'scale'
            : k === 'arrowright' || k === 'arrowleft'
            ? 'x'
            : 'z';
        const step = { turn: 1, scale: 0.01, x: 0.05, z: -0.05 }[field];
        change({ ...delta, [field]: clean(delta[field] + step * sign) });
        notify('');
      } else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const span = at ? Math.max(at.right - at.left, at.front - at.back, 1) + 2 : 0;
  return (
    <section className="studio-section arrange-editor">
      <div className="studio-controls">
        <strong>{selected.length} selected</strong>
        <button disabled={!items.length} onClick={() => reset(all ? [] : items.map((o) => o.id))}>
          {all && items.length ? 'Clear selection' : 'Select all'}
        </button>
        <button disabled={pending || selected.length < 2} onClick={() => group(true)}>
          Group
        </button>
        <button disabled={pending || !hasGroup} onClick={() => group(false)}>
          Ungroup
        </button>
        <button
          disabled={!selected.length || pending}
          onClick={startCopy}
          title="Duplicate (Ctrl or ⌘ D)"
        >
          Duplicate
        </button>
        <label>
          <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
          Snap to guides
        </label>
      </div>
      <div className="arrange-layout">
        <div className="arrange-plan">
          <ExhibitionMap
            setup={setup}
            floor={s.activeFloor}
            viewBox={
              at && focused ? [at.x - span / 2, at.z - span / 2, span, span].join(' ') : undefined
            }
            label="Arrange objects"
            onPoint={move}
            onObject={toggle}
          >
            {at && (
              <g pointerEvents="none">
                {(['x', 'z'] as const).map((axis) => {
                  const aligned = guides[axis].some((n) => Math.abs(n - at[axis]) < 0.001);
                  return (
                    <line
                      key={axis}
                      x1={axis === 'x' ? at.x : 0}
                      x2={axis === 'x' ? at.x : s.width}
                      y1={axis === 'z' ? at.z : 0}
                      y2={axis === 'z' ? at.z : s.height}
                      stroke={aligned ? '#00755a' : '#955632'}
                      strokeWidth={aligned ? 0.053 : 0.029}
                      strokeDasharray={aligned ? '' : '.12 .09'}
                    />
                  );
                })}
                {adjusted.map((o) => (
                  <polygon
                    key={o.id}
                    points={outline(o)}
                    fill={copy ? '#437962' : '#c96e2f'}
                    fillOpacity=".53"
                    stroke="#812d0d"
                    strokeWidth=".055"
                  />
                ))}
                <rect
                  x={at.left - 0.1}
                  y={at.back - 0.1}
                  width={at.right - at.left + 0.2}
                  height={at.front - at.back + 0.2}
                  fill="none"
                  stroke="#812d0d"
                  strokeWidth=".036"
                  strokeDasharray=".16 .08"
                />
              </g>
            )}
          </ExhibitionMap>
          <small>
            {!items.length
              ? 'Add pieces with Decor or Lamps to begin.'
              : copy
              ? 'Tap an empty area to position the copies.'
              : 'Select pieces on the plan or in the list. Tap empty space to move them together. Green lines mark aligned centers.'}
          </small>
          <div className="arrange-list">
            {items.map((o, i) => (
              <button key={o.id} aria-pressed={ids.includes(o.id)} onClick={() => toggle(o.id)}>
                {i + 1} · {o.name ?? models[o.kind].name}
                {o.groupId ? ' · Group ' + (1 + groups.indexOf(o.groupId)) : ''}
              </button>
            ))}
          </div>
        </div>
        <div className="arrange-settings">
          {at && (
            <small role="status">
              {tool === 'v'
                ? 'G Move · R Rotate · S Scale · F Focus'
                : (tool === 'g' ? 'Move' : tool === 'r' ? 'Rotate' : 'Scale') +
                  ' with arrows · Enter to apply · Esc to cancel'}
            </small>
          )}
          <fieldset disabled={!at}>
            <legend>{copy ? 'Position copies' : 'Transform selection'}</legend>
            <div className="arrange-fields">
              {(['x', 'z', 'rise', 'turn', 'scale'] as const).map((k) => (
                <label key={k}>
                  {
                    {
                      x: 'Move X (m)',
                      z: 'Move Z (m)',
                      rise: 'Move up (m)',
                      turn: 'Turn (°)',
                      scale: 'Scale (%)',
                    }[k]
                  }
                  <NumberField
                    step={k === 'scale' || k === 'turn' ? 1 : 0.05}
                    value={k === 'scale' ? clean(delta.scale * 100) : delta[k]}
                    onChange={(e) => {
                      change({ ...delta, [k]: +e.target.value / (k === 'scale' ? 100 : 1) });
                      notify('');
                    }}
                  />
                </label>
              ))}
            </div>
            <small>
              Scale changes spacing and resizable pieces. Lamps and columns keep their size.
            </small>
          </fieldset>
          <fieldset disabled={selected.length < 2}>
            <legend>Align and space</legend>
            <div className="arrange-fields">
              {modes.map((m) => (
                <button
                  key={m}
                  disabled={m.startsWith('Space') && selected.length < 3}
                  aria-pressed={m === mode}
                  onClick={() => setMode(m === mode ? undefined : m)}
                >
                  {m}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="studio-controls">
            <button className="light-apply" disabled={!at || !pending} onClick={() => apply()}>
              {copy ? 'Place copies' : 'Apply arrangement'}
            </button>
            <button
              disabled={!previous || !at || pending}
              title="Shift+R"
              onClick={() => previous && apply(previous)}
            >
              Repeat last action
            </button>
            <button disabled={!pending} onClick={() => reset(ids)}>
              Reset
            </button>
          </div>
          {message && <p role="alert">{message}</p>}
        </div>
      </div>
    </section>
  );
}
