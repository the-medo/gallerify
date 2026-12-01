import { useState } from 'react';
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
  const [gap, setGap] = useState(0.22),
    [height, setHeight] = useState(1.35),
    [rearrange, setRearrange] = useState(false);
  const [proposal, setProposal] = useState<{
    key: string;
    result: ReturnType<typeof planHanging>;
  } | null>(null);
  const [message, setMessage] = useState('');
  const options = { ids, wallIds, gap, elevation: height, rearrange };
  const key = JSON.stringify([setup, s.artworks, options]);
  const fresh = proposal?.key === key;
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((i) => i !== id) : [...list, id];
  return (
    <section className="studio-section">
      <fieldset>
        <legend>Artworks in hanging order</legend>
        <label>
          <input
            type="checkbox"
            checked={rearrange}
            onChange={(e) => setRearrange(e.target.checked)}
          />
          Allow moving a previously hung work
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
                  (id) => rearrange || !s.placements.some((p) => p.artworkId === id),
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
          {setup.walls.map((w, i) => (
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
          Center height (m)
          <input
            type="number"
            min=".05"
            max="6"
            step=".05"
            value={height}
            onChange={(e) => setHeight(Number(e.target.value))}
          />
        </label>
        <button
          disabled={!ids.length || !wallIds.length}
          onClick={() => {
            setProposal({ key, result: planHanging(setup, s.artworks, options) });
            setMessage('');
          }}
        >
          Preview hanging
        </button>
      </div>
      {proposal && (
        <>
          <div className="hang-preview">
            <Canvas
              camera={{ position: [setup.dimensions.width, 8, setup.dimensions.height], fov: 50 }}
            >
              <GalleryScene
                setup={{ ...setup, placements: proposal.result.placements }}
                artworks={s.artworks}
              />
              <OrbitControls target={[0, 1, 0]} />
            </Canvas>
          </div>
          <p>{proposal.result.placed.length} placements proposed.</p>
          {proposal.result.skipped.map((r) => (
            <p key={r.id}>
              {s.artworks[r.id]?.title} · {r.reason}
            </p>
          ))}
          {!fresh && <p role="alert">The gallery or options changed. Preview again.</p>}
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
              setProposal(null);
            }}
          >
            Accept arrangement
          </button>
          <button onClick={() => setProposal(null)}>Cancel proposal</button>
        </>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
