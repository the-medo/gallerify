import NumberField from './NumberField.tsx';
import { useMemo, useState } from 'react';
import { useStore, gallerySetupFrom } from '../../store/store.ts';
import { anchorKey, navigation } from '../../utils/navigation.ts';
import { worksInScene } from '../../lib/publication.ts';
export default function TourEditor({ initialStop }: { initialStop?: number }) {
  const s = useStore(),
    scene = useMemo(() => gallerySetupFrom(s), [s]),
    nav = useMemo(() => navigation(scene), [scene]),
    tour = s.tour ?? [];
  const works = worksInScene(scene);
  const [id, setId] = useState(
    initialStop === undefined ? '' : tour[initialStop]?.placementId ?? '',
  );
  const placement = works.find((p) => p.id === id) ?? works[0];
  const make = (p: (typeof works)[number]) => {
    const wall = scene.placements.find((w) => w.id === p.id);
    return {
      placementId: p.id,
      anchor: wall ? anchorKey(scene, wall) : undefined,
      seconds: 4,
      caption: '',
    };
  };
  return (
    <section className="studio-section">
      <div className="studio-controls">
        <button
          disabled={!works.length}
          onClick={() => s.edit('Generate tour', { tour: works.slice(0, 200).map(make) })}
        >
          Generate tour from arrangement
        </button>
        {works.length > 200 && <small>Automatic tours include the first 200 works.</small>}
        <label>
          Artwork stop
          <select value={placement?.id ?? ''} onChange={(e) => setId(e.target.value)}>
            {works.map((p, i) => (
              <option key={p.id} value={p.id}>
                {i + 1}. {s.artworks[p.artworkId]?.title}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={!placement || tour.length >= 200}
          onClick={() => s.edit('Add tour stop', { tour: [...tour, make(placement)] })}
        >
          Add stop
        </button>
      </div>
      <ol className="tour-stops">
        {tour.map((stop, i) => {
          const p = works.find((p) => p.id === stop.placementId);
          const update = (changes: Partial<typeof stop>) =>
            s.edit('Edit tour stop', {
              tour: tour.map((v, j) => (i === j ? { ...v, ...changes } : v)),
            });
          const reorder = (j: number) => {
            const list = tour.slice();
            [list[i], list[j]] = [list[j], list[i]];
            s.edit('Reorder tour', { tour: list });
          };
          return (
            <li
              data-highlight={initialStop === i}
              data-health-focus={initialStop === i}
              tabIndex={-1}
              key={i + '-' + stop.placementId}
            >
              <strong>{p ? s.artworks[p.artworkId]?.title : 'Removed artwork'}</strong>
              {!nav.stopView(stop) && (
                <p role="alert">
                  This stop needs a reachable view.{' '}
                  <button
                    disabled={!placement}
                    onClick={() => update({ ...make(placement), view: undefined })}
                  >
                    Repair with selected artwork
                  </button>
                </p>
              )}
              <form
                key={JSON.stringify(stop)}
                className="studio-controls"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  update({
                    caption: String(data.get('caption')),
                    seconds: Number(data.get('seconds')),
                  });
                }}
              >
                <label>
                  Caption
                  <input name="caption" maxLength={500} defaultValue={stop.caption} />
                </label>
                <label>
                  Seconds
                  <NumberField
                    required
                    step=".5"
                    min="1"
                    max="30"
                    name="seconds"
                    defaultValue={stop.seconds}
                  />
                </label>
                <button>Save stop</button>
              </form>
              <div className="studio-controls">
                <button disabled={!i} onClick={() => reorder(i - 1)}>
                  Move earlier
                </button>
                <button disabled={i === tour.length - 1} onClick={() => reorder(i + 1)}>
                  Move later
                </button>
                <button
                  onClick={() =>
                    s.edit('Remove tour stop', { tour: tour.filter((_, j) => j !== i) })
                  }
                >
                  Remove stop
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
