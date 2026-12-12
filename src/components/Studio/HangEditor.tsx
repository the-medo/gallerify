import NumberField from './NumberField.tsx';
import SalonPreview from './SalonPreview.tsx';
import { useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useStore, gallerySetupFrom } from '../../store/store.ts';
import { planHanging } from '../../utils/autoHang.ts';
import GalleryScene from '../Canvas/3D/GalleryScene.tsx';
export default function HangEditor() {
  const s = useStore(),
    setup = gallerySetupFrom(s);
  const [ids, setIds] = useState<string[]>(() =>
    Object.keys(s.artworks).filter((id) => !s.placements.some((p) => p.artworkId === id)),
  );
  const [wallIds, setWalls] = useState<string[]>(Object.keys(s.walls));
  const [style, setStyle] = useState<'row' | 'salon'>('row');
  const [gap, setGap] = useState(0.22),
    [height, setHeight] = useState(1.35),
    [rearrange, setRearrange] = useState(false);
  const [proposal, setProposal] = useState<{
    key: string;
    style: typeof style;
    result: ReturnType<typeof planHanging>;
  } | null>(null);
  const [message, setMessage] = useState('');
  const summary = useRef<HTMLParagraphElement>(null),
    previewButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (proposal) summary.current?.focus();
  }, [proposal]);
  function closeProposal() {
    setProposal(null);
    previewButton.current?.focus();
  }
  const options = { style, floor: s.activeFloor, ids, wallIds, gap, elevation: height, rearrange };
  const key = JSON.stringify([setup, s.artworks, options]);
  const fresh = proposal?.key === key;
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((i) => i !== id) : [...list, id];
  return (
    <section className="studio-section">
      <fieldset className="hang-styles">
        <legend>Hanging style</legend>
        {(['row', 'salon'] as const).map((mode) => (
          <label key={mode}>
            <input
              type="radio"
              name="hanging-style"
              checked={style === mode}
              onChange={() => setStyle(mode)}
            />
            <span>
              <strong>{mode === 'row' ? 'Single row' : 'Salon wall'}</strong>
              <small>
                {mode === 'row'
                  ? 'Line up centers at eye level.'
                  : 'Group works above and beside one another.'}
              </small>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Artworks in hanging order</legend>
        <label>
          <input
            type="checkbox"
            checked={rearrange}
            onChange={(e) => setRearrange(e.target.checked)}
          />
          Allow moving works already on this floor
        </label>
        <div className="studio-choices">
          {Object.values(s.artworks).map((a) => (
            <label key={a.id}>
              <input
                type="checkbox"
                checked={ids.includes(a.id)}
                onChange={() => setIds(toggle(ids, a.id))}
              />
              {a.title}
            </label>
          ))}
        </div>
        <div className="studio-controls">
          <button
            onClick={() =>
              setIds(
                Object.keys(s.artworks).filter(
                  (id) =>
                    !s.placements.some((p) => p.artworkId === id) ||
                    (rearrange &&
                      s.placements.some((p) => p.artworkId === id && s.walls[p.wallId])),
                ),
              )
            }
          >
            Select available
          </button>
          <button onClick={() => setIds([...ids].reverse())}>Reverse order</button>
        </div>
        {ids.length > 0 && <p>{ids.map((id) => s.artworks[id]?.title).join(' → ')}</p>}
      </fieldset>
      <details>
        <summary>Target walls ({wallIds.length})</summary>
        <button onClick={() => setWalls(wallIds.length ? [] : Object.keys(s.walls))}>
          {wallIds.length ? 'Clear walls' : 'Select all walls'}
        </button>
        <div className="studio-choices">
          {Object.values(s.walls).map((w, i) => (
            <label key={w.id}>
              <input
                type="checkbox"
                checked={wallIds.includes(w.id)}
                onChange={() => setWalls(toggle(wallIds, w.id))}
              />
              Wall {i + 1}
            </label>
          ))}
        </div>
      </details>
      <div className="studio-controls">
        <label>
          Spacing
          <select value={gap} onChange={(e) => setGap(Number(e.target.value))}>
            <option value="0.12">Compact</option>
            <option value="0.22">Balanced</option>
            <option value="0.4">Spacious</option>
          </select>
        </label>
        <label>
          {style === 'salon' ? 'Group center height (m)' : 'Center height (m)'}
          <NumberField
            min=".05"
            max="6"
            step=".05"
            value={height}
            onChange={(e) => setHeight(Number(e.target.value))}
          />
        </label>
        <button
          ref={previewButton}
          disabled={!ids.length || !wallIds.length || height < 0.05 || height > 6}
          onClick={() => {
            setProposal({ key, style, result: planHanging(setup, s.artworks, options) });
            setMessage('');
          }}
        >
          Preview hanging
        </button>
      </div>
      {proposal && (
        <>
          <div className="studio-controls proposal-actions">
            <p tabIndex={-1} ref={summary}>
              {proposal.result.placed.length} placements proposed.
            </p>
            <button
              disabled={!fresh || !proposal.result.placed.length}
              onClick={() => {
                const current = useStore.getState();
                if (
                  JSON.stringify([gallerySetupFrom(current), current.artworks, options]) !==
                  proposal.key
                ) {
                  setMessage('The gallery changed. Preview again.');
                  return;
                }
                s.edit('Automatically hang artwork', { placements: proposal.result.placements });
                setMessage(proposal.result.placed.length + ' works hung.');
                closeProposal();
              }}
            >
              Accept arrangement
            </button>
            <button onClick={closeProposal}>Cancel proposal</button>
          </div>
          {!fresh && <p role="alert">The gallery or options changed. Preview again.</p>}
          {proposal.style === 'salon' ? (
            <SalonPreview
              placed={proposal.result.placed}
              placements={proposal.result.placements}
              walls={s.walls}
              artworks={s.artworks}
            />
          ) : (
            <div className="hang-preview">
              <Canvas
                camera={{ position: [setup.dimensions.width, 8, setup.dimensions.height], fov: 50 }}
              >
                <GalleryScene
                  onlyFloor={s.activeFloor}
                  setup={{ ...setup, placements: proposal.result.placements }}
                  artworks={s.artworks}
                />
                <OrbitControls target={[0, 1, 0]} />
              </Canvas>
            </div>
          )}
          {proposal.result.skipped.map((r) => (
            <p key={r.id}>
              {s.artworks[r.id]?.title} · {r.reason}
            </p>
          ))}
        </>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
