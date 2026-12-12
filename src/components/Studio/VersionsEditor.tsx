import { useEffect, useState } from 'react';
import { galleries, type GalleryVersion } from '../../lib/gallery-client.ts';
import { useStore } from '../../store/store.ts';
import { floorName, floorsOf } from '../../utils/floors.ts';
import ExhibitionMap from './ExhibitionMap.tsx';
import InteriorPreview from './InteriorPreview.tsx';
function SessionHistory() {
  const past = useStore((s) => s.past),
    future = useStore((s) => s.future);
  const rows = [
    'Earliest available state',
    ...past.map((p) => p.label),
    ...future
      .slice()
      .reverse()
      .map((p) => p.label),
  ];
  function jump(index: number) {
    const { undo, redo } = useStore.getState();
    for (let i = 0; i < Math.abs(past.length - index); i++) (index < past.length ? undo : redo)();
  }
  return (
    <details className="session-history">
      <summary>
        Session history · {past.length} changes · {future.length} to redo
      </summary>
      <small>
        Jump to a step in this tab. A new edit replaces the steps ahead. Saved versions are below.
      </small>
      <div>
        {rows.map((name, i) => (
          <button key={i} aria-pressed={i === past.length} onClick={() => jump(i)}>
            {i} · {name}
            {i === past.length ? ' (current)' : i > past.length ? ' (redo)' : ''}
          </button>
        ))}
      </div>
    </details>
  );
}
export default function VersionsEditor({
  galleryId,
  save,
  revision,
}: {
  galleryId: string;
  save: () => Promise<boolean>;
  revision: () => number;
}) {
  const [rows, list] = useState<GalleryVersion[]>([]),
    [label, name] = useState(''),
    [picked, pick] = useState(0),
    [busy, wait] = useState(false),
    [message, notify] = useState('');
  const [floor, level] = useState(0);
  const selected = rows.find((r) => r.revision === picked) ?? rows[0];
  const setup = selected?.setup;
  const stages = setup ? floorsOf(setup) : [],
    active = Math.min(floor, stages.length - 1);
  const current = revision();
  useEffect(() => {
    let active = true;
    galleries.versions(galleryId).then(
      (result) => {
        if (active) list(result);
      },
      () => {
        if (active) notify('Could not load versions.');
      },
    );
    return () => {
      active = false;
    };
  }, [galleryId, current]);
  async function act(restore = false) {
    wait(true);
    notify('');
    try {
      if (!(await save())) throw Error('Save your current draft before continuing.');
      if (restore) {
        const target = await galleries.version(galleryId, selected.revision);
        useStore.getState().applyExhibition(target, 'Restore version ' + selected.revision);
        notify(
          'Version ' +
            selected.revision +
            ' restored to your draft. Undo returns to the previous design.',
        );
      } else {
        const result = await galleries.checkpoint(galleryId, revision(), label.trim());
        list(await galleries.versions(galleryId));
        pick(result.revision);
        level(0);
        name('');
        notify('Saved a named version.');
      }
    } catch (error) {
      notify((error as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="studio-section versions-editor">
      <SessionHistory />
      <div className="studio-controls">
        <input
          aria-label="Version name"
          placeholder="Name this version"
          maxLength={64}
          value={label}
          onChange={(e) => name(e.target.value)}
        />
        <button disabled={busy || !label.trim()} onClick={() => act()}>
          Save version
        </button>
        <small>
          16 recent saves and 12 named versions. Naming the same revision again updates its label.
        </small>
      </div>
      {message && <p role="status">{message}</p>}
      {setup ? (
        <div className="version-layout">
          <div className="inside-preview">
            <InteriorPreview
              preview={setup}
              original={setup}
              floor={active}
              focus={{ x: setup.dimensions.width / 2, z: setup.dimensions.height / 2 }}
              initial="Above"
              caption={'Version ' + selected.revision}
            />
            <div className="studio-controls">
              <select
                aria-label="Snapshot floor"
                value={active}
                onChange={(e) => level(+e.target.value)}
              >
                {stages.map((_, i) => (
                  <option value={i} key={i}>
                    {floorName(i)}
                  </option>
                ))}
              </select>
              <button disabled={busy} onClick={() => act(true)}>
                Restore version
              </button>
            </div>
            <small>
              Restores all floors and settings. Published visits stay unchanged until you republish.
            </small>
          </div>
          <div className="version-list">
            {rows.map((r) => (
              <button
                key={r.revision}
                disabled={busy}
                aria-pressed={r === selected}
                onClick={() => {
                  pick(r.revision);
                  level(0);
                  notify('');
                }}
              >
                <ExhibitionMap
                  label={'Snapshot ' + r.revision}
                  floor={0}
                  setup={r.setup}
                  onPoint={() => {}}
                />
                <span>
                  <strong>
                    {r.label || 'Autosave'} · v{r.revision}
                  </strong>
                  <small>{new Date(r.savedAt).toLocaleString()}</small>
                  <small>
                    {r.setup.placements.length} hung · {r.setup.experience?.objects.length ?? 0}{' '}
                    objects
                  </small>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p>
          Name the current design to keep it. Earlier revisions appear here as you save changes.
        </p>
      )}
    </section>
  );
}
