import { hasOpenings } from '../../utils/architecture.ts';
import { defaults } from '../../lib/experience.ts';
import { captureLight, recallLight } from '../../utils/lightPresets.ts';
import { useMemo, useState, useEffect, Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { daylight, moods, type Lighting, type Sunlight } from '../../lib/studio.ts';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { inRoom } from '../../utils/floors.ts';
import { placementTransform } from '../../utils/artworkGeometry.ts';
import { useFloorRooms } from './useFloorRooms.ts';
import GalleryScene from '../Canvas/3D/GalleryScene.tsx';
import ExhibitionMap from './ExhibitionMap.tsx';

function Slider({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.05,
  change,
  degrees = false,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  change: (n: number) => void;
  degrees?: boolean;
}) {
  return (
    <label>
      <span>
        {label}{' '}
        <b aria-hidden="true">
          {degrees ? Math.round(value) + '°' : Math.round(100 * value) + '%'}
        </b>
      </span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  );
}

export default function LightingEditor() {
  const s = useStore(),
    floor = s.activeFloor;
  const setup = useMemo(() => gallerySetupFrom(s), [s]);
  const rooms = useFloorRooms();
  const [index, select] = useState(0),
    [work, focus] = useState(s.selectedPlacementId);
  const [lighting, set] = useState<Lighting>(s.lighting ?? moods.neutral);
  const [placements, hang] = useState(s.placements);
  const [experience, previewExperience] = useState(s.experience);
  const [name, setName] = useState(''),
    [selected, setSelected] = useState(''),
    [notice, notify] = useState('');
  const presets = s.experience?.presets ?? [];
  const preset = presets.find((p) => p.name === selected);
  useEffect(() => {
    set(s.lighting ?? moods.neutral);
    hang(s.placements);
    previewExperience(s.experience);
  }, [s.lighting, s.placements, s.experience]);
  const scene = useMemo(
    () => ({ ...setup, lighting, placements, experience }),
    [setup, lighting, placements, experience],
  );
  function savePreset() {
    const key = name.trim();
    if (!key) return;
    if (presets.length >= 12)
      return notify('Remove a preset to make space. Each gallery can hold 12.');
    if (presets.some((p) => p.name === key)) return notify('Choose another name for this preset.');
    const next = [...presets, captureLight(scene, key)];
    s.edit('Save lighting preset', {
      lighting,
      placements,
      experience: { ...(experience ?? defaults), presets: next },
    });
    setSelected(key);
    setName('');
    notify('Preset saved with the current lighting.');
  }
  function previewPreset() {
    if (!preset) return;
    const patch = recallLight(setup, preset);
    if (typeof patch === 'string') return notify(patch);
    set(patch.lighting);
    hang(patch.placements);
    previewExperience(patch.experience);
    notify('Previewing ' + preset.name + '. Apply lighting to keep it.');
  }

  const sun = lighting.sun ?? {
    ...daylight,
    shadows: hasOpenings(setup.architecture) || lighting.quality === 'high',
  };
  const changeSun = (changes: Partial<Sunlight>) =>
    set({ ...lighting, sun: { ...sun, ...changes } });
  const room = rooms[index] ?? rooms[0];
  const belongs = (p: { floor: number; x: number; z: number }) =>
    floor === p.floor && inRoom(room, p);
  const current = lighting.rooms?.find(belongs);
  const local = (change?: { brightness?: number; warmth?: number }) => {
    const others = (lighting.rooms ?? []).filter((r) => !belongs(r));
    if (change)
      others.push({ floor, ...room.label, brightness: 1, warmth: 0.5, ...current, ...change });
    set({ ...lighting, rooms: others.length ? others : undefined });
  };
  const ids = placements.filter((p) => {
    const wall = s.walls[p.wallId];
    if (!wall) return false;
    const [x, , z] = placementTransform(p, wall, s.width, s.height).position;
    return inRoom(room, { x: x + s.width / 2, z: z + s.height / 2 });
  });
  const piece = ids.find((p) => p.id === work) ?? ids[0];
  const spots = placements.filter((p) => p.spotlight);
  const limit = lighting.quality === 'high' ? 8 : 4;
  function spot(intensity: number, beam: number) {
    hang(
      placements.map((p) =>
        p === piece ? { ...p, spotlight: intensity ? { intensity, beam } : undefined } : p,
      ),
    );
  }
  const x = room.label.x - s.width / 2,
    z = room.label.z - s.height / 2;
  const scale = Math.max(room.areas[0].width, room.areas[0].depth, 5);
  const dirty =
    lighting !== (s.lighting ?? moods.neutral) ||
    placements !== s.placements ||
    experience !== s.experience;
  const roomName = (r: typeof room, i: number) =>
    setup.experience?.chapters.find((c) => c.floor === floor && inRoom(r, c))?.name ??
    'Room ' + (i + 1);
  return (
    <section className="studio-section light-studio">
      <div className="light-stage">
        <div className="light-model">
          <Canvas
            key={index}
            shadows
            dpr={[1, 1.5]}
            camera={{ position: [x + 0.44 * scale, 1 + 0.94 * scale, z + 0.77 * scale], fov: 51 }}
          >
            <Suspense fallback={null}>
              <GalleryScene onlyFloor={floor} setup={scene} artworks={s.artworks} />
            </Suspense>
            <OrbitControls target={[x, 1, z]} minDistance={0.6} maxPolarAngle={Math.PI / 2} />
          </Canvas>
        </div>
        <ExhibitionMap
          setup={scene}
          floor={floor}
          label="Choose a room to light"
          room={index}
          onPoint={(p) => {
            const i = rooms.findIndex((r) => inRoom(r, p));
            if (i >= 0) select(i);
          }}
        />
        <small>
          Orbit or zoom to check the light. Select a room on the map. Use Lamps to place individual
          fixtures.
        </small>
        <button
          className="light-apply"
          disabled={!dirty}
          onClick={() => {
            s.edit('Change lighting', { lighting, placements, experience });
            notify('');
          }}
        >
          {dirty ? 'Apply lighting' : 'Lighting applied'}
        </button>
      </div>
      <div className="light-settings">
        <fieldset className="preset-light">
          <legend>Lighting presets</legend>
          <div className="studio-controls">
            <input
              aria-label="Preset name"
              placeholder="Evening opening"
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button disabled={!name.trim()} onClick={savePreset}>
              Save preset
            </button>
          </div>
          {presets.length > 0 && (
            <div className="studio-controls">
              <select
                aria-label="Saved lighting"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">Choose preset</option>
                {presets.map((p) => (
                  <option key={p.name}>{p.name}</option>
                ))}
              </select>
              <button disabled={!preset} onClick={previewPreset}>
                Preview preset
              </button>
              <button
                disabled={!preset || dirty}
                onClick={() => {
                  s.edit('Delete lighting preset', {
                    experience: {
                      ...(s.experience ?? defaults),
                      presets: presets.filter((p) => p !== preset),
                    },
                  });
                  setSelected('');
                  notify('');
                }}
              >
                Delete preset
              </button>
            </div>
          )}
          <small>
            {notice ||
              'Save and apply the sky, room lights, lamps and artwork spots across this gallery.'}
          </small>
        </fieldset>
        <fieldset>
          <legend>Sky &amp; sunlight</legend>
          <div className="studio-controls">
            {(['day', 'night'] as const).map((period) => (
              <button
                key={period}
                aria-pressed={sun.period === period}
                onClick={() => changeSun({ period })}
              >
                {period === 'day' ? 'Day' : 'Night'}
              </button>
            ))}
            <label>
              <input
                type="checkbox"
                checked={sun.shadows}
                onChange={(e) => changeSun({ shadows: e.target.checked })}
              />
              Soft shadows
            </label>
          </div>
          <Slider
            label={sun.period === 'night' ? 'Moonlight' : 'Sunlight'}
            value={sun.intensity}
            max={3}
            change={(intensity) => changeSun({ intensity })}
          />
          <Slider
            degrees
            label="Direction"
            value={sun.direction}
            max={360}
            step={1}
            change={(direction) => changeSun({ direction })}
          />
          <Slider
            degrees
            label="Elevation"
            value={sun.altitude}
            min={5}
            max={90}
            step={1}
            change={(altitude) => changeSun({ altitude })}
          />
        </fieldset>
        <fieldset>
          <legend>Room light</legend>
          <select
            aria-label="Room lighting"
            value={index}
            onChange={(e) => select(Number(e.target.value))}
          >
            {rooms.map((r, i) => (
              <option value={i} key={i}>
                {roomName(r, i)}
              </option>
            ))}
          </select>
          <Slider
            label="Room brightness"
            min={0.2}
            max={2}
            value={current?.brightness ?? 1}
            change={(brightness) => local({ brightness })}
          />
          <Slider
            label="Cool to warm"
            value={current?.warmth ?? 0.5}
            change={(warmth) => local({ warmth })}
          />
          <button disabled={!current} onClick={() => local()}>
            Reset room
          </button>
        </fieldset>
        <fieldset>
          <legend>
            Artwork spotlight · {spots.length}/{limit}
          </legend>
          {piece ? (
            <>
              <select
                aria-label="Light artwork"
                value={piece.id}
                onChange={(e) => focus(e.target.value)}
              >
                {ids.map((p) => (
                  <option key={p.id} value={p.id}>
                    {s.artworks[p.artworkId]?.title ?? 'Artwork'}
                  </option>
                ))}
              </select>
              <Slider
                label="Spotlight power"
                max={10}
                step={0.1}
                value={piece.spotlight?.intensity ?? 0}
                change={(v) => spot(v, piece.spotlight?.beam ?? 0.75)}
              />
              {piece.spotlight && (
                <Slider
                  degrees
                  label="Beam angle"
                  min={9}
                  max={74}
                  step={1}
                  value={(piece.spotlight.beam * 180) / Math.PI}
                  change={(v) => spot(piece.spotlight!.intensity, (v * Math.PI) / 180)}
                />
              )}
            </>
          ) : (
            <small>Hang a work here to add a spotlight.</small>
          )}
          {spots.length > limit && (
            <p role="status">
              Only the first {limit} spotlights render. Lower other lights to zero or change
              quality.
            </p>
          )}
          <select
            aria-label="Render quality"
            value={lighting.quality}
            onChange={(e) => set({ ...lighting, quality: e.target.value as Lighting['quality'] })}
          >
            <option value="standard">Standard · 4 artwork spots</option>
            <option value="high">High · 8 artwork spots</option>
          </select>
        </fieldset>
      </div>
    </section>
  );
}
