import { useEffect, useRef, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { objectKinds, type Furnishing, type ObjectKind } from '../../lib/experience.ts';
import { models } from '../../lib/models.ts';
import { canSwap, decorate, decorationLabel, type Decoration } from '../../utils/decorating.ts';
import { byStack, placementsOverlap } from '../../utils/artworkGeometry.ts';
import { isTyping } from '../Studio/shortcuts.ts';

export function ReplaceModel({
  item,
  replace,
  disabled,
}: {
  item: Furnishing;
  replace: (kind: ObjectKind) => void;
  disabled?: boolean;
}) {
  return (
    <label>
      Replace with
      <select
        aria-label="Replace model"
        disabled={disabled || item.locked}
        value=""
        onChange={(e) => {
          if (e.target.value) replace(e.target.value as ObjectKind);
        }}
      >
        <option value="">{models[item.kind].name}</option>
        {objectKinds
          .filter((k) => k !== item.kind && canSwap(item, k))
          .map((k) => (
            <option key={k} value={k}>
              {models[k].name}
            </option>
          ))}
      </select>
    </label>
  );
}

export default function DecorateMenu({ status }: { status: (s: string) => void }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const state = useStore(),
    art = state.placements.find((p) => p.id === state.selectedPlacementId);
  const item = state.experience?.objects.find((o) => o.id === state.selectedObjectId && !o.hidden);
  const beneath =
    art && state.walls[art.wallId]
      ? state.placements
          .filter((p) => p.id !== art.id && placementsOverlap(art, p, state.walls))
          .sort(byStack)
          .reverse()
      : [];
  const [offset, shift] = useState(0);
  const last = state.lastDecoration;
  const [notice, notify] = useState('');
  function run(action: Decoration) {
    const s = useStore.getState(),
      id = s.selectedPlacementId ?? s.selectedObjectId;
    const result = id
      ? decorate(gallerySetupFrom(s), s.walls, id, action)
      : 'Select a piece to edit.';
    if (typeof result === 'string') {
      notify(result);
      status(result);
      return;
    }
    s.edit(decorationLabel(action), result.change, action);
    if ('placements' in result.change) s.selectPlacement(result.id);
    else s.selectObject(result.id);
    if (menu.current) menu.current.open = false;
    notify('');
    status(decorationLabel(action) + ' · applied');
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !last ||
        e.repeat ||
        !e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.key.toLowerCase() !== 'r' ||
        isTyping(e) ||
        document.querySelector('dialog[open],canvas[data-dragging]')
      )
        return;
      e.preventDefault();
      run(last);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <details
      className="camera-menu decorate-menu"
      ref={menu}
      onToggle={(e) => {
        if (e.currentTarget.open) {
          notify('');
          const r = e.currentTarget.getBoundingClientRect();
          shift(Math.min(0, window.innerWidth - 258 - r.left));
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.open = false;
      }}
    >
      <summary>Actions</summary>
      <div className="camera-options" style={{ left: offset }}>
        <strong>
          {art
            ? state.artworks[art.artworkId]?.title ?? 'Artwork'
            : item?.name ?? (item ? models[item.kind].name : 'Select a piece')}
        </strong>
        {!!beneath.length && (
          <label>
            Overlapping works
            <select
              aria-label="Select overlapping artwork"
              value=""
              onChange={(e) => {
                if (!e.target.value) return;
                state.selectPlacement(e.target.value);
                status('Selected the covered artwork.');
                menu.current!.open = false;
              }}
            >
              <option value="">Pick underneath…</option>
              {beneath.map((p) => (
                <option key={p.id} value={p.id}>
                  {state.placements.indexOf(p) + 1}.{' '}
                  {state.artworks[p.artworkId]?.title ?? 'Artwork'}
                </option>
              ))}
            </select>
          </label>
        )}
        {art && (
          <div className="frame-tools">
            <button
              onClick={() => {
                useStore.setState({ copiedFrame: art.frame ?? null });
                status('Frame style copied. Select another artwork.');
                menu.current!.open = false;
              }}
            >
              Copy frame
            </button>
            <button
              disabled={state.copiedFrame === undefined}
              onClick={() => run({ type: 'frame', frame: state.copiedFrame ?? undefined })}
            >
              Paste frame
            </button>
          </div>
        )}
        {item && <ReplaceModel item={item} replace={(kind) => run({ type: 'replace', kind })} />}
        <button
          disabled={!last || (!item && !art)}
          onClick={() => last && run(last)}
          title="Shift+R"
          aria-label="Repeat last action"
        >
          Repeat {last ? decorationLabel(last).toLowerCase() : 'last action'} · ⇧R
        </button>
        <span>
          {notice || 'Alt-drag to duplicate. Double-click to approach. Drag near an edge to pan.'}
        </span>
      </div>
    </details>
  );
}
