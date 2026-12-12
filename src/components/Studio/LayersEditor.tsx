import { useEffect, useMemo, useState } from 'react';
import { EyeOpenIcon, EyeClosedIcon, LockClosedIcon, LockOpen1Icon } from '@radix-ui/react-icons';
import { authClient } from '../../lib/auth-client.ts';
import { defaults, MAX_LAMPS, type Furnishing } from '../../lib/experience.ts';
import { models } from '../../lib/models.ts';
import { libraryModels } from '../../lib/model-library.ts';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { adjust, centre, copies, unchanged } from '../../utils/arrangeObjects.ts';
import { outline } from '../../utils/furnishing.ts';
import { decorIssue, decorPlacementIssue } from '../../utils/directEditing.ts';
import type { WalkPosition } from '../../utils/walking.ts';
import ExhibitionMap from './ExhibitionMap.tsx';
import ModelIcon from './ModelIcon.tsx';

const nameOf = (o: Furnishing) => o.layer ?? (o.lamp ? 'Lighting' : 'Decor');
function read(key: string) {
  try {
    const list = JSON.parse(sessionStorage.getItem(key) ?? '[]') as Furnishing[];
    return Array.isArray(list) &&
      list.every(
        (o) =>
          o &&
          Object.prototype.hasOwnProperty.call(models, o.kind) &&
          isFinite(o.x) &&
          isFinite(o.z),
      )
      ? list
      : [];
  } catch {
    return [];
  }
}
export default function LayersEditor({ initialId }: { initialId?: string }) {
  const s = useStore(),
    exp = s.experience ?? defaults;
  const setup = useMemo(() => gallerySetupFrom(s), [s]);
  const items = exp.objects.filter((o) => o.floor === s.activeFloor);
  const owner = authClient.useSession().data?.user.id;
  const key = 'gallerify.objects.' + owner;
  const [clip, setClip] = useState<Furnishing[]>([]);
  const [ghost, setGhost] = useState<Furnishing[]>([]);
  const [selected, setSelected] = useState<string[]>(initialId ? [initialId] : []),
    [message, notify] = useState('');
  const [name, setName] = useState('');
  const chosen = items.filter((o) => selected.includes(o.id));
  const [query, search] = useState(''),
    [closed, fold] = useState<string[]>([]);
  const titleOf = (o: Furnishing) => o.name ?? models[o.kind].name + ' ' + (items.indexOf(o) + 1);
  const matches = items.filter((o) =>
    [titleOf(o), nameOf(o), models[o.kind].name].some((k) =>
      k.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const layers = [...new Set(items.map(nameOf))];
  useEffect(() => {
    if (owner) setClip(read(key));
  }, [key, owner]);
  function select(ids: string[]) {
    setSelected(ids);
    setGhost([]);
    notify('');
  }
  function toggle(id: string) {
    select(selected.includes(id) ? selected.filter((i) => i !== id) : [...selected, id]);
  }
  function update(list: Furnishing[], patch: Partial<Furnishing>) {
    const objects = exp.objects.map((o) => (list.includes(o) ? { ...o, ...patch } : o));
    const experience = { ...exp, objects };
    if (patch.hidden === false) {
      const issue = decorPlacementIssue(setup, { ...setup, experience });
      if (issue) return notify(issue);
    }
    s.edit('name' in patch ? 'Rename object' : 'Update layers', { experience });
    notify('');
  }
  function copy() {
    if (!chosen.length || !owner) return;
    try {
      sessionStorage.setItem(key, JSON.stringify(chosen));
      setClip(chosen);
      notify('Copied. Open another gallery in this tab and choose Layers → Paste.');
    } catch {
      notify('Clipboard storage is unavailable in this tab.');
    }
  }
  async function paste() {
    if (!clip.length) return;
    if (clip.some((o) => o.artworkId && !s.artworks[o.artworkId]))
      return notify('A copied artwork is no longer available.');
    if (clip.some((o) => o.modelId)) {
      try {
        const library = await libraryModels.list();
        if (clip.some((o) => o.modelId && !library.some((m) => m.id === o.modelId)))
          return notify('A copied model is no longer available.');
      } catch {
        return notify('Could not check the model library.');
      }
    }
    const next = copies(clip).map((o) => ({
      ...o,
      floor: s.activeFloor,
      hidden: false,
      locked: false,
    }));
    select([]);
    setGhost(next);
  }
  function move(p: WalkPosition) {
    if (!ghost.length) return;
    const c = centre(ghost);
    setGhost(
      adjust(ghost, {
        ...unchanged,
        x: Math.round(p.x * 20) / 20 - c.x,
        z: Math.round(p.z * 20) / 20 - c.z,
      }),
    );
  }
  const draft = { ...exp, objects: [...exp.objects, ...ghost] };
  const issue = !ghost.length
    ? ''
    : draft.objects.length > 80 || draft.objects.filter((o) => o.lamp).length > MAX_LAMPS
    ? 'Keep within 80 objects and 12 lamps.'
    : decorIssue(setup, { ...setup, experience: draft });
  function commit() {
    if (issue || !ghost.length) return;
    s.edit('Paste objects', { experience: draft });
    select(ghost.map((o) => o.id));
    notify('Pasted on this floor.');
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        document.querySelector('.command-dialog[open]') ||
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.repeat ||
        (e.target instanceof HTMLElement &&
          e.target.closest('input,textarea,select,[contenteditable=true]'))
      )
        return;
      if (e.key.toLowerCase() === 'c' && chosen.length) {
        e.preventDefault();
        copy();
      }
      if (e.key.toLowerCase() === 'v' && clip.length) {
        e.preventDefault();
        void paste();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });
  function switches(list: Furnishing[], label: string) {
    const hidden = list.every((o) => o.hidden),
      locked = list.every((o) => o.locked);
    return (
      <>
        <button
          title={(hidden ? 'Show ' : 'Hide ') + label}
          aria-label={(hidden ? 'Show ' : 'Hide ') + label}
          onClick={() => update(list, { hidden: !hidden })}
        >
          {hidden ? <EyeClosedIcon /> : <EyeOpenIcon />}
        </button>
        <button
          title={(locked ? 'Unlock ' : 'Lock ') + label}
          aria-label={(locked ? 'Unlock ' : 'Lock ') + label}
          onClick={() => update(list, { locked: !locked })}
        >
          {locked ? <LockClosedIcon /> : <LockOpen1Icon />}
        </button>
      </>
    );
  }
  return (
    <section className="studio-section layer-editor">
      <div className="studio-controls">
        <button
          onClick={() => select(chosen.length === items.length ? [] : items.map((o) => o.id))}
          disabled={!items.length}
        >
          {chosen.length && chosen.length === items.length ? 'Clear selection' : 'Select all'}
        </button>
        <button
          title="Copy selection (Ctrl or ⌘ C)"
          onClick={copy}
          disabled={!chosen.length || !owner}
        >
          Copy{chosen.length ? ' · ' + chosen.length : ''}
        </button>
        <button
          title="Paste into this gallery (Ctrl or ⌘ V)"
          onClick={paste}
          disabled={!clip.length}
        >
          Paste{clip.length ? ' · ' + clip.length : ''}
        </button>
        <input
          aria-label="Layer name"
          placeholder="New or existing layer"
          maxLength={42}
          list="layer-options"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <datalist id="layer-options">
          {layers.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </datalist>
        <button
          disabled={!chosen.length || !name.trim()}
          onClick={() => {
            update(chosen, { layer: name.trim() });
            setName('');
          }}
        >
          Move to layer
        </button>
      </div>
      <div className="layer-layout">
        <div className="layer-preview">
          <ExhibitionMap
            label="Layer plan"
            setup={setup}
            floor={s.activeFloor}
            onPoint={move}
            onObject={ghost.length ? undefined : toggle}
          >
            {(ghost.length ? ghost : chosen).map((o) => (
              <polygon
                pointerEvents="none"
                points={outline(o)}
                key={o.id}
                fill={issue ? '#c94927' : '#347970'}
                fillOpacity={0.36}
                stroke={issue ? '#ac3a1c' : '#2f544c'}
                strokeWidth={0.08}
                strokeDasharray={o.hidden ? '.12 .08' : undefined}
              />
            ))}
          </ExhibitionMap>
          {ghost.length ? (
            <div className="studio-controls">
              <button disabled={!!issue} onClick={commit}>
                Place copies
              </button>
              <button onClick={() => setGhost([])}>Cancel paste</button>
              <small>Tap the plan to move the copies together.</small>
            </div>
          ) : (
            <small>
              Click pieces to select. Copy and paste across galleries in the same tab. Hidden pieces
              stay in your draft and reserve their space.
            </small>
          )}
          {(issue || message) && <p role={issue ? 'alert' : 'status'}>{issue || message}</p>}
        </div>
        <div className="layer-list">
          <input
            type="search"
            aria-label="Search layers and objects"
            placeholder="Find a layer or piece…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {chosen.length === 1 && (
            <form
              className="studio-controls"
              key={chosen[0].id + chosen[0].name}
              onSubmit={(e) => {
                e.preventDefault();
                if (chosen[0].locked) return;
                const name = String(new FormData(e.currentTarget).get('name')).trim();
                update(chosen, { name: name || undefined });
              }}
            >
              <input
                maxLength={64}
                aria-label="Object name"
                placeholder={titleOf(chosen[0])}
                name="name"
                disabled={chosen[0].locked}
                defaultValue={chosen[0].name}
              />
              <button disabled={chosen[0].locked} title="Clear the name to restore the model label">
                Rename object
              </button>
            </form>
          )}
          {items.length > 0 && !matches.length && (
            <small>No matches. Try a model or layer name.</small>
          )}
          {!items.length && (
            <p>Add a piece in Decor or Lamps, or paste a selection from another gallery.</p>
          )}
          {layers.map((layer) => {
            const list = matches.filter((o) => nameOf(o) === layer);
            if (!list.length) return null;
            const expanded = !!query || !closed.includes(layer);
            return (
              <section key={layer}>
                <div className="layer-row layer-title">
                  <button onClick={() => select(list.map((o) => o.id))}>
                    {layer} · {list.length}
                  </button>
                  {!query && (
                    <button
                      aria-label={(expanded ? 'Collapse ' : 'Expand ') + layer}
                      aria-expanded={expanded}
                      onClick={() =>
                        fold(expanded ? [...closed, layer] : closed.filter((k) => k !== layer))
                      }
                    >
                      {expanded ? '▾' : '▸'}
                    </button>
                  )}
                  {switches(list, layer + (query ? ' matches' : ' layer'))}
                </div>
                {expanded &&
                  list.map((o) => {
                    const title = titleOf(o);
                    return (
                      <div key={o.id} className="layer-row">
                        <button
                          data-health-focus={initialId === o.id}
                          aria-pressed={selected.includes(o.id)}
                          onClick={() => toggle(o.id)}
                        >
                          <ModelIcon kind={o.kind} />
                          {title}
                        </button>
                        {switches([o], title)}
                      </div>
                    );
                  })}
              </section>
            );
          })}
        </div>
      </div>
    </section>
  );
}
