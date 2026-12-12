import { isTyping } from './shortcuts.ts';
import { decorate, decorationLabel, applyFrame, draggedAction } from '../../utils/decorating.ts';
import NumberField from './NumberField.tsx';
import { wallTextureMap, WALL_TEXTURE_SIZE } from '../../utils/textures.ts';
import { wallPanels } from '../../utils/wallGeometry.ts';
import { fitFrame } from '../../utils/dragPlacement.ts';
import { applyPlacements } from '../../utils/directEditing.ts';
import { useEffect, useRef, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { artworkMediaUrl, type ArtworkPlacement } from '../../lib/artwork.ts';
import { frameColors, type Frame } from '../../lib/studio.ts';
import {
  bringFramesForward,
  byStack,
  wallBasis,
  placementsOverlap,
  placementIssue,
  faceCoordinates,
  hangingSurface,
  HANGING_TOP,
  outerSize,
} from '../../utils/artworkGeometry.ts';
import { alignPieces, arrangementIssue, type Alignment } from '../../utils/arrange.ts';

const defaultFrame: Frame = { style: 'none', thickness: 0.03, depth: 0.02, mount: 0 };
export default function WallEditor() {
  const state = useStore();
  const [wallId, setWallId] = useState(
    () =>
      state.placements.find((p) => p.id === state.selectedPlacementId)?.wallId ||
      Object.keys(state.selectedWallIds)[0] ||
      '',
  );
  const [side, setSide] = useState<1 | -1>(
    () => state.placements.find((p) => p.id === state.selectedPlacementId)?.side ?? 1,
  );
  const [ids, select] = useState<string[]>(
    state.selectedPlacementId ? [state.selectedPlacementId] : [],
  );
  const [multi, setMulti] = useState(false),
    [grid, setGrid] = useState(true),
    [zoom, setZoom] = useState(1);
  const [message, setMessage] = useState('');
  const [frame, setFrame] = useState<Frame>(defaultFrame);
  const [draft, setDraft] = useState<ArtworkPlacement[] | null>(null);
  const gesture = useRef<{
    copyFrom?: string;
    pointer: number;
    anchor: ArtworkPlacement;
    latest?: ArtworkPlacement[];
    x: number;
    y: number;
    pieces: ArtworkPlacement[];
    scale: number;
    resize: boolean;
  } | null>(null);
  const plane = useRef<HTMLDivElement>(null);
  const wall = state.walls[wallId] ?? Object.values(state.walls)[0];
  const surface = hangingSurface(wall, state.walls);
  const span = surface.max - surface.min + 0.08;
  const left = side === 1 ? surface.min - 0.04 : -surface.max - 0.04;
  const segments = Object.values(state.walls).flatMap((w) => {
    const t = wallBasis(w),
      dx = w.line.start.x - wall.line.start.x,
      dz = w.line.start.y - wall.line.start.y;
    if (Math.abs(dx * surface.z - dz * surface.x) > 1e-6) return [];
    const direction = (t.x * surface.x + t.z * surface.z) * side;
    if (!direction) return [];
    const from = (dx * surface.x + dz * surface.z) * side,
      finish = w.glass
        ? { color: '#98c8cb' }
        : (direction > 0 ? w.front : w.back) ?? { textureId: w.textureId };
    return wallPanels(w, state.walls).flatMap((i) => {
      const a = from + i.start * direction,
        b = from + i.end * direction;
      const min = Math.max(left, Math.min(a, b)),
        max = Math.min(left + span, Math.max(a, b));
      return max > min
        ? [
            {
              min,
              width: max - min,
              bottom: Math.max(0, i.bottom),
              height: i.top - Math.max(0, i.bottom),
              finish,
            },
          ]
        : [];
    });
  });
  const wallHeight = Math.max(
    wall.height ?? HANGING_TOP,
    ...segments.map((s) => s.height + s.bottom),
  );
  const visible = state.placements
    .filter((p) => {
      const c = faceCoordinates(p, wall, side, state.walls);
      return c && c.center >= left && c.center <= left + span;
    })
    .sort(byStack);
  const selected = visible.filter((p) => ids.includes(p.id));
  const firstFrame = selected[0]?.frame,
    firstId = selected[0]?.id;
  useEffect(() => setFrame(firstFrame ?? defaultFrame), [firstId, firstFrame]);
  function apply(pieces: ArtworkPlacement[], label: string, add = false, copyFrom?: string) {
    const changed = new Set(pieces.map((p) => p.id));
    const stationary = state.placements.filter((p) => !changed.has(p.id));
    const placements = [...stationary, ...pieces];
    const issue = arrangementIssue(pieces, placements, state.walls, !add || !!copyFrom);
    if (issue) {
      setMessage(issue);
      return;
    }
    const overlap = pieces.some((p) =>
      stationary.some((q) => placementsOverlap(p, q, state.walls)),
    );
    setMessage(overlap ? 'Placed on top of another artwork.' : '');
    const doc = gallerySetupFrom(state);
    const change = add
      ? { placements: overlap ? bringFramesForward(placements, changed) : placements }
      : applyPlacements(doc, pieces, overlap);
    const action =
      label === 'Frame artwork'
        ? { type: 'frame' as const, frame: pieces[0]?.frame }
        : (!add || copyFrom) && pieces.length === 1 && label !== 'Change spotlights'
        ? draggedAction(doc, change, state.walls, copyFrom ?? pieces[0].id, pieces[0].id)
        : undefined;
    state.edit(label, change, action);
    select(pieces.map((p) => p.id));
  }
  const move = (pieces: ArtworkPlacement[], dx: number, dy: number) =>
    pieces.map((p) => ({
      ...p,
      u: p.u + dx * faceCoordinates(p, wall, side, state.walls)!.direction,
      elevation: p.elevation + dy,
    }));
  function duplicate() {
    const copies = selected.map((p) => ({ ...p, id: crypto.randomUUID() }));
    for (let delta = 0.1; delta < span; delta += 0.1)
      for (const sign of [1, -1]) {
        const moved = move(copies, sign * delta, 0);
        if (!arrangementIssue(moved, [...state.placements, ...moved], state.walls)) {
          apply(moved, 'Duplicate artwork', true, selected[0].id);
          return;
        }
      }
    setMessage('No clear space on this face for the duplicate.');
  }
  function cancel() {
    gesture.current = null;
    setDraft(null);
  }
  function dragTo(e: React.PointerEvent) {
    const g = gesture.current;
    if (
      !g ||
      e.pointerId !== g.pointer ||
      (!g.latest && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 3)
    )
      return;
    const snap = (v: number) => (grid && !e.altKey && !e.shiftKey ? Math.round(v * 20) / 20 : v);
    const center = faceCoordinates(g.anchor, wall, side, state.walls)!.center;
    const offset = (e.clientX - g.x) / g.scale;
    const dx = snap(center + offset) - center;
    const dy = snap(g.anchor.elevation + (g.y - e.clientY) / g.scale) - g.anchor.elevation;
    const at = (fraction: number) =>
      g.resize
        ? g.pieces.map((p) => {
            const ratio = p.height / p.width;
            const target = Math.max(0.05, 0.05 / ratio, snap(p.width + offset * 2));
            const width = p.width + fraction * (target - p.width);
            return { ...p, width, height: width * ratio };
          })
        : move(g.pieces, dx * fraction, dy * fraction);
    let next = at(1);
    if (!g.resize && next.length === 1) {
      const fit = fitFrame(next[0], state.walls);
      if (!fit) return;
      next = [fit];
    } else if (next.some((p) => placementIssue(p, state.walls))) {
      // Stop a resize or the entire group at the limiting frame edge.
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (at(mid).some((p) => placementIssue(p, state.walls))) hi = mid;
        else lo = mid;
      }
      next = at(lo);
    }
    g.latest = next;
    setDraft(next);
  }
  const last = state.lastDecoration;
  const repeatable = selected.length === 1 && (last?.type === 'art' || last?.type === 'frame');
  function repeat() {
    if (!repeatable || gesture.current) return;
    const result = decorate(gallerySetupFrom(state), state.walls, selected[0].id, last);
    if (typeof result === 'string') return setMessage(result);
    state.edit(decorationLabel(last), result.change, last);
    select([result.id]);
    setMessage(decorationLabel(last) + ' · applied');
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !repeatable ||
        !e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.repeat ||
        isTyping(e) ||
        e.key.toLowerCase() !== 'r' ||
        document.querySelector('.command-dialog[open]')
      )
        return;
      e.preventDefault();
      repeat();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const options = Object.values(state.walls);
  return (
    <section className="studio-section">
      <div className="studio-controls">
        <label>
          Wall
          <select
            value={wall.id}
            onChange={(e) => {
              setWallId(e.target.value);
              select([]);
            }}
          >
            {options.map((w, i) => (
              <option value={w.id} key={w.id}>
                Wall {i + 1} · ({w.line.start.x}, {w.line.start.y}) → ({w.line.end.x},{' '}
                {w.line.end.y})
              </option>
            ))}
          </select>
        </label>
        <label>
          Face
          <select
            value={side}
            onChange={(e) => {
              setSide(Number(e.target.value) as 1 | -1);
              select([]);
            }}
          >
            <option value={1}>Front</option>
            <option value={-1}>Back</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />
          Select several
        </label>
        <label>
          <input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} />5 cm
          snap
        </label>
        <button onClick={() => setZoom(Math.min(5, zoom * 1.4))}>Zoom in</button>
        <button onClick={() => setZoom(1)}>Fit wall</button>
      </div>
      {visible.length > 1 && (
        <div className="studio-controls">
          <label>
            Pick artwork
            <select
              value={selected.length === 1 ? selected[0].id : ''}
              onChange={(e) => {
                select(e.target.value ? [e.target.value] : []);
                setMessage('');
              }}
            >
              <option value="">Select by name…</option>
              {visible
                .slice()
                .reverse()
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {state.placements.indexOf(p) + 1}.{' '}
                    {state.artworks[p.artworkId]?.title ?? 'Artwork'}
                  </option>
                ))}
            </select>
          </label>
        </div>
      )}
      <div className="wall-scroll">
        <div
          ref={plane}
          className={'wall-elevation ' + (grid ? 'grid' : '')}
          style={{
            width: 'min(' + zoom * 100 + '%,' + (40 * zoom * span) / wallHeight + 'dvh)',
            aspectRatio: span + '/' + wallHeight,
          }}
          onPointerMove={dragTo}
          onPointerCancel={(e) => {
            if (gesture.current?.pointer === e.pointerId) cancel();
          }}
          onLostPointerCapture={(e) => {
            if (gesture.current?.pointer === e.pointerId) cancel();
          }}
          onPointerUp={(e) => {
            const g = gesture.current;
            if (g?.pointer !== e.pointerId) return;
            dragTo(e);
            if (g.latest)
              apply(
                g.latest,
                g.copyFrom ? 'Duplicate artwork' : g.resize ? 'Resize artwork' : 'Move artwork',
                !!g.copyFrom,
                g.copyFrom,
              );
            cancel();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && gesture.current) {
              e.preventDefault();
              e.stopPropagation();
              cancel();
              return;
            }
            if (
              !selected.length ||
              !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
            )
              return;
            e.preventDefault();
            const n = e.shiftKey ? 0.1 : 0.01;
            apply(
              move(
                selected,
                e.key === 'ArrowRight' ? n : e.key === 'ArrowLeft' ? -n : 0,
                e.key === 'ArrowUp' ? n : e.key === 'ArrowDown' ? -n : 0,
              ),
              'Nudge artwork',
            );
          }}
        >
          {segments.map((segment, i) => (
            <div
              aria-hidden="true"
              key={i}
              className="wall-solid"
              style={{
                left: ((segment.min - left) / span) * 100 + '%',
                width: (segment.width / span) * 100 + '%',
                bottom: (segment.bottom / wallHeight) * 100 + '%',
                height: (segment.height / wallHeight) * 100 + '%',
                backgroundColor: 'color' in segment.finish ? segment.finish.color : '#ddd4c4',
                backgroundImage:
                  'textureId' in segment.finish
                    ? 'url(' + wallTextureMap[segment.finish.textureId] + ')'
                    : undefined,
                backgroundSize:
                  (WALL_TEXTURE_SIZE / segment.width) * 100 +
                  '% ' +
                  (WALL_TEXTURE_SIZE / segment.height) * 100 +
                  '%',
              }}
            />
          ))}
          {grid && (
            <div
              className="wall-measurements"
              aria-hidden="true"
              style={{
                backgroundSize: (0.25 / span) * 100 + '% ' + (0.25 / wallHeight) * 100 + '%',
              }}
            />
          )}
          {(gesture.current?.copyFrom && draft ? [...visible, ...draft] : visible).map(
            (original) => {
              const p = draft?.find((d) => d.id === original.id) ?? original;
              const c = faceCoordinates(p, wall, side, state.walls)!;
              const size = outerSize(p);
              const art = state.artworks[p.artworkId];
              const active = ids.includes(p.id);
              const start = (e: React.PointerEvent, resize = false) => {
                if (e.button !== 0 || gesture.current || !e.isPrimary) return;
                e.stopPropagation();
                if (multi || e.shiftKey) {
                  select(active ? ids.filter((id) => id !== p.id) : [...ids, p.id]);
                  return;
                }
                const originals = active ? selected : [p];
                const copying = e.altKey && !resize;
                const pieces = copying
                  ? originals.map((a) => ({ ...a, id: crypto.randomUUID() }))
                  : originals;
                select(originals.map((a) => a.id));
                e.currentTarget.setPointerCapture(e.pointerId);
                gesture.current = {
                  copyFrom: copying ? p.id : undefined,
                  pointer: e.pointerId,
                  anchor: p,
                  x: e.clientX,
                  y: e.clientY,
                  pieces,
                  scale: plane.current!.getBoundingClientRect().width / span,
                  resize,
                };
              };
              return (
                <button
                  key={p.id}
                  aria-label={art?.title ?? 'Artwork'}
                  aria-pressed={active}
                  className="wall-piece"
                  style={{
                    zIndex:
                      gesture.current?.copyFrom && draft?.includes(p) ? 2 : active ? 1 : undefined,
                    left: ((c.center - left - size.width / 2) / span) * 100 + '%',
                    top: ((wallHeight - p.elevation - size.height / 2) / wallHeight) * 100 + '%',
                    width: (size.width / span) * 100 + '%',
                    height: (size.height / wallHeight) * 100 + '%',
                    background: p.frame ? frameColors[p.frame.style] : '#fff',
                  }}
                  onPointerDown={(e) => start(e)}
                  onClick={(e) => {
                    if (e.detail === 0)
                      select(
                        multi
                          ? active
                            ? ids.filter((id) => id !== p.id)
                            : [...ids, p.id]
                          : [p.id],
                      );
                  }}
                >
                  <span
                    style={{
                      width: ((p.width + 2 * (p.frame?.mount ?? 0)) / size.width) * 100 + '%',
                      height: ((p.height + 2 * (p.frame?.mount ?? 0)) / size.height) * 100 + '%',
                    }}
                  />
                  {art && (
                    <img
                      draggable={false}
                      alt=""
                      src={artworkMediaUrl(art, 'thumbnail')}
                      style={{
                        width: (p.width / size.width) * 100 + '%',
                        height: (p.height / size.height) * 100 + '%',
                      }}
                    />
                  )}
                  {active && <i className="resize-art" onPointerDown={(e) => start(e, true)} />}
                </button>
              );
            },
          )}
        </div>
      </div>
      <p>
        {span.toFixed(2)} m × {wallHeight.toFixed(2)} m · {selected.length} selected
      </p>
      {visible.length > 0 && (
        <div className="studio-controls">
          <button onClick={() => select(visible.map((p) => p.id))}>Select all on face</button>
          <button disabled={!selected.length} onClick={duplicate}>
            Duplicate
          </button>
          <button title="Shift+R" disabled={!repeatable} onClick={repeat}>
            Repeat last action
          </button>
          <button
            disabled={!selected.length}
            onClick={() => {
              state.edit('Remove artwork', {
                placements: state.placements.filter((p) => !selected.includes(p)),
              });
              select([]);
            }}
          >
            Remove selected
          </button>
        </div>
      )}
      {selected.length === 1 && (
        <form
          key={JSON.stringify(selected[0])}
          className="studio-controls"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const p = selected[0],
              width = Number(data.get('width'));
            apply(
              [
                {
                  ...p,
                  u: Number(data.get('u')),
                  elevation: Number(data.get('y')),
                  width,
                  height: (p.height * width) / p.width,
                },
              ],
              'Position artwork',
            );
          }}
        >
          {[
            ['u', 'Along wall', selected[0].u],
            ['y', 'Center height', selected[0].elevation],
            ['width', 'Art width', selected[0].width],
          ].map(([key, label, val]) => (
            <label key={key}>
              {label} (m)
              <NumberField step="any" required name={String(key)} defaultValue={val} />
            </label>
          ))}
          <button>Apply position</button>
        </form>
      )}
      <fieldset disabled={!selected.length}>
        <legend>Frame and mount</legend>
        <div className="studio-controls">
          <label>
            Frame
            <select
              aria-label="Frame"
              value={frame.style}
              onChange={(e) => setFrame({ ...frame, style: e.target.value as Frame['style'] })}
            >
              {Object.keys(frameColors).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {(['thickness', 'depth', 'mount'] as const).map((key) => (
            <label key={key}>
              {key} (cm)
              <NumberField
                min={0}
                max={key === 'mount' ? 20 : 10}
                step="1"
                value={Math.round(frame[key] * 100)}
                onChange={(e) =>
                  setFrame({
                    ...frame,
                    [key]: Math.min(
                      key === 'mount' ? 0.2 : 0.1,
                      Math.max(0, Number(e.target.value) / 100),
                    ),
                  })
                }
              />
            </label>
          ))}
          <button
            onClick={() =>
              apply(
                selected.map((p) => ({ ...p, frame })),
                'Frame artwork',
              )
            }
          >
            Apply frame
          </button>
          <button
            disabled={selected.length !== 1}
            onClick={() => {
              useStore.setState({ copiedFrame: selected[0].frame ?? null });
              setMessage('Frame style copied. Select the destination artwork.');
            }}
          >
            Copy frame
          </button>
          <button
            disabled={state.copiedFrame === undefined}
            onClick={() => {
              const frame = state.copiedFrame ?? undefined;
              const change = applyFrame(gallerySetupFrom(state), state.walls, selected, frame);
              if (typeof change === 'string') return setMessage(change);
              state.edit('Paste frame', change, { type: 'frame', frame });
              setMessage('Frame style applied.');
            }}
          >
            Paste frame
          </button>
        </div>
      </fieldset>
      <form
        key={selected[0]?.id}
        className="studio-controls"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const intensity = Number(f.get('intensity'));
          apply(
            selected.map((p) => ({
              ...p,
              spotlight: intensity ? { intensity, beam: Number(f.get('beam')) } : undefined,
            })),
            'Change spotlights',
          );
        }}
      >
        <label>
          Spotlight intensity
          <NumberField
            name="intensity"
            min="0"
            max="10"
            step=".1"
            defaultValue={selected[0]?.spotlight?.intensity ?? 0}
          />
        </label>
        <label>
          Beam angle (rad)
          <NumberField
            name="beam"
            min=".15"
            max="1.3"
            step=".05"
            defaultValue={selected[0]?.spotlight?.beam ?? 0.65}
          />
        </label>
        <button disabled={!selected.length}>Apply spotlight</button>
      </form>
      <fieldset disabled={selected.length < 2}>
        <legend>Align outer frame edges</legend>
        <div className="studio-controls">
          {(
            ['left', 'right', 'top', 'bottom', 'centers', 'middle', 'distribute'] as Alignment[]
          ).map((mode) => (
            <button
              key={mode}
              onClick={() =>
                apply(alignPieces(selected, wall, side, state.walls, mode), 'Align artwork')
              }
            >
              {mode === 'distribute' ? 'Equal gaps' : mode}
            </button>
          ))}
        </div>
      </fieldset>
      <p role="status">{message}</p>
    </section>
  );
}
