import { Suspense, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  curateExhibition,
  colorFamily,
  roomStyles,
  type RoomStyle,
  type Palette,
  type Grouping,
} from '../../utils/curation.ts';
import { artworkMediaUrl, type Artwork } from '../../lib/artwork.ts';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import {
  generateExhibition,
  styles,
  type ExhibitionStyle,
} from '../../utils/generateExhibition.ts';
import GalleryScene from '../Canvas/3D/GalleryScene.tsx';

async function analyze(works: Artwork[]) {
  const palette: Palette = {};
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  for (let i = 0; i < works.length; i += 6) {
    await Promise.all(
      works.slice(i, i + 6).map(async (a) => {
        const image = new Image();
        image.src = artworkMediaUrl(a, 'thumbnail');
        await image.decode();
        ctx.clearRect(0, 0, 48, 48);
        ctx.drawImage(image, 0, 0, 48, 48);
        palette[a.id] = colorFamily(ctx.getImageData(0, 0, 48, 48).data);
      }),
    );
  }
  return palette;
}

export default function GenerateEditor({ onApply }: { onApply: () => void }) {
  const s = useStore();
  const [style, setStyle] = useState<ExhibitionStyle>('minimal');
  const [ids, setIds] = useState(() => Object.keys(s.artworks).slice(0, 200));
  const [grouping, group] = useState<Grouping | 'simple'>('simple');
  const [roomStyle, setRoomStyle] = useState<RoomStyle>('Classic');
  const [furnish, setFurnish] = useState(true);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [preview, setPreview] = useState<{
    key: string;
    result: ReturnType<typeof generateExhibition> | ReturnType<typeof curateExhibition>;
  }>();
  const key = JSON.stringify([
    ids,
    grouping,
    furnish,
    roomStyle,
    style,
    s.artworks,
    gallerySetupFrom(s),
  ]);
  const plan = preview?.key === key ? preview.result : null;
  const all = Object.values(s.artworks);
  const size = plan ? Math.max(plan.preset.width, plan.preset.height) : 0;
  async function propose() {
    setBusy(true);
    setError('');
    setPreview(undefined);
    try {
      const palette = grouping === 'color' ? await analyze(ids.map((id) => s.artworks[id])) : {};
      const result =
        grouping === 'simple'
          ? generateExhibition(s.artworks, ids, style)
          : curateExhibition(
              s.artworks,
              ids,
              style,
              grouping,
              palette,
              furnish ? roomStyle : false,
            );
      setPreview({ key, result });
    } catch {
      setError(
        'Could not prepare the preview. Check that the selected images load or try another grouping.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="studio-section curate">
      <h3>Create from artwork</h3>
      {!all.length ? (
        <p>Add images in the Art panel first, then return to design your exhibition.</p>
      ) : (
        <>
          <div className="curate-themes">
            {(Object.keys(styles) as ExhibitionStyle[]).map((k) => {
              const theme = styles[k];
              return (
                <button key={k} aria-pressed={style === k} onClick={() => setStyle(k)}>
                  <span className={'theme-model ' + k} style={{ background: theme.color }}>
                    <i />
                    <i />
                    <i />
                  </span>
                  <strong>{theme.title}</strong>
                  <small>{theme.caption}</small>
                </button>
              );
            })}
          </div>
          <div className="studio-controls">
            <label>
              Group artworks
              <select value={grouping} onChange={(e) => group(e.target.value as typeof grouping)}>
                <option value="simple">Selection order</option>
                <option value="color">By color</option>
                <option value="theme">By theme</option>
              </select>
            </label>
            {grouping !== 'simple' && (
              <label>
                <input
                  type="checkbox"
                  checked={furnish}
                  onChange={(e) => setFurnish(e.target.checked)}
                />
                Furnish rooms
              </label>
            )}
            {grouping !== 'simple' && furnish && (
              <label>
                Room style
                <select
                  value={roomStyle}
                  onChange={(e) => setRoomStyle(e.target.value as RoomStyle)}
                >
                  {roomStyles.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
            )}
            {grouping !== 'simple' && (
              <small>
                {grouping === 'color'
                  ? 'Samples thumbnail colors in your browser.'
                  : 'Uses subject keywords in titles, descriptions and media.'}{' '}
                Groups share rooms when needed.
              </small>
            )}
          </div>
          <details>
            <summary>
              Artwork selection · {ids.length} of {all.length}
            </summary>
            <div className="studio-controls">
              <button onClick={() => setIds(all.slice(0, 200).map((a) => a.id))}>
                Select up to 200
              </button>
              <button onClick={() => setIds([])}>Clear selection</button>
            </div>
            <div className="curate-works">
              {all.map((a) => (
                <label key={a.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(a.id)}
                    disabled={ids.length >= 200 && !ids.includes(a.id)}
                    onChange={() =>
                      setIds(ids.includes(a.id) ? ids.filter((i) => i !== a.id) : [...ids, a.id])
                    }
                  />
                  <img loading="lazy" src={artworkMediaUrl(a, 'thumbnail')} alt="" />
                  {a.title}
                </label>
              ))}
            </div>
          </details>
          <div className="studio-controls">
            <button disabled={!ids.length || busy} onClick={propose}>
              {busy ? 'Preparing preview…' : 'Preview exhibition'}
            </button>
            {error ? (
              <small role="alert">{error}</small>
            ) : (
              <small>
                {grouping === 'simple'
                  ? 'We’ll match a floor plan to your selection and build a guided tour.'
                  : 'Design connected rooms, check sightlines and build a guided tour.'}
              </small>
            )}
          </div>
          {plan && (
            <>
              <div className="proposal-grid">
                <div className="hang-preview">
                  <Canvas
                    shadows
                    camera={{ position: [size * 0.78, size * 1.32, size * 0.96], fov: 48 }}
                  >
                    <Suspense fallback={null}>
                      <GalleryScene onlyFloor={0} setup={plan.setup} artworks={s.artworks} />
                    </Suspense>
                    <OrbitControls target={[0, 1, 0]} />
                  </Canvas>
                </div>
                <div className="proposal-summary">
                  <h3>{plan.preset.name}</h3>
                  <p>
                    {plan.preset.width} × {plan.preset.height} m · {plan.setup.placements.length}{' '}
                    works · {plan.setup.tour?.length} stops
                  </p>
                  {'groups' in plan && (
                    <div className="curated-rooms">
                      {plan.groups.map((g, i) => (
                        <div key={i}>
                          <i style={{ backgroundColor: g.color }} />
                          {g.name}
                          <small>{g.count} works</small>
                        </div>
                      ))}
                      <small>
                        {plan.setup.experience?.objects.length} furnishings ·{' '}
                        {plan.setup.experience?.objects.filter((o) => o.lamp).length} lamps ·{' '}
                        {plan.setup.placements.length} clear views
                      </small>
                    </div>
                  )}
                  {plan.cover && (
                    <figure>
                      <img
                        alt=""
                        src={artworkMediaUrl(s.artworks[plan.cover.artworkId], 'thumbnail')}
                      />
                      <figcaption>
                        Suggested cover · {s.artworks[plan.cover.artworkId].title}
                      </figcaption>
                    </figure>
                  )}
                  <small>Change the cover later in Export.</small>
                </div>
              </div>
              {plan.skipped.length > 0 && (
                <div role="alert">
                  <strong>{plan.skipped.length} will stay in the library</strong>
                  {plan.skipped.map((item) => (
                    <p key={item.id}>
                      {s.artworks[item.id]?.title} · {item.reason}
                    </p>
                  ))}
                </div>
              )}
              <p>
                Applying replaces this draft’s layout, text, decor, cover and tour. Your originals
                and published exhibition stay unchanged.
              </p>
              <div className="studio-controls proposal-actions">
                <button
                  disabled={!plan.cover}
                  onClick={() => {
                    const current = useStore.getState();
                    if (
                      key !==
                      JSON.stringify([
                        ids,
                        grouping,
                        furnish,
                        roomStyle,
                        style,
                        current.artworks,
                        gallerySetupFrom(current),
                      ])
                    )
                      return;
                    current.applyExhibition(plan.setup);
                    onApply();
                  }}
                >
                  Apply exhibition
                </button>
                <button onClick={() => setPreview(undefined)}>Cancel preview</button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
