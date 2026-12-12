import { isTyping } from '../Studio/shortcuts.ts';
import { canWalkAt, createWalkSpace, getWalkEntrance } from '../../utils/walking.ts';
import { bounds, stairRect } from '../../utils/floors.ts';
import FloorPicker from '../Studio/FloorPicker.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import Preview2d from './Preview2d.tsx';
import Preview3d from './Preview3d.tsx';
import DecorateMenu from './DecorateMenu.tsx';
import CameraMenu, { type Focus } from './CameraMenu.tsx';
import type CameraControlsImpl from 'camera-controls';
import { usePreference } from '../Studio/preferences.ts';
import TextureSelector from '../TextureSelector/TextureSelector.tsx';
import { galleryPresets } from '../../presets/galleryPresets.ts';
import FloorTextureSelector from '../TextureSelector/FloorTextureSelector.tsx';
import { PlayIcon } from '@radix-ui/react-icons';
import GalleryWalk from '../Walking/GalleryWalk.tsx';

function EditorWalk({ name, onExit }: { name: string; onExit: () => void }) {
  const [setup] = useState(() => gallerySetupFrom(useStore.getState()));
  const artworks = useStore((state) => state.artworks);
  return <GalleryWalk name={name} setup={setup} artworks={artworks} onExit={onExit} />;
}

export default function Preview({
  dark = false,
  showMaterials = true,
  galleryName,
  galleryId,
  request,
}: {
  request?: { id: string; message: string };
  galleryId?: string;
  dark?: boolean;
  showMaterials?: boolean;
  galleryName?: string;
}) {
  const previewMode = useStore((state) => state.previewMode);
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const activePresetId = useStore((state) => state.activePresetId);
  const ground = useStore((s) => (s.activeFloor === 0 ? s.walls : s.groundPlan.walls));
  const architecture = useStore((s) => s.architecture);
  const entrance = useStore((s) => s.entrance),
    stair = useStore((s) => s.upperFloors?.[0]?.stair),
    step = useStore((s) => s.stepSize);
  const valid = useMemo(() => {
    const walls = Array.isArray(ground) ? Object.fromEntries(ground.map((w) => [w.id, w])) : ground;
    const space = createWalkSpace(walls, width, height, architecture);
    if (stair) space.obstacles.push(bounds(stairRect(stair), width, height));
    return canWalkAt(entrance ?? getWalkEntrance(space, step), space);
  }, [ground, width, height, stair, entrance, step, architecture]);
  const activePreset = galleryPresets.find((preset) => preset.id === activePresetId);
  const viewport = useRef<HTMLDivElement>(null);
  const [snap, setSnap] = usePreference('snap', true);
  const [editing, edit] = useState(false),
    [message, status] = useState('');
  const controls = useRef<CameraControlsImpl>(null);
  const [split, splitView] = usePreference('split', false),
    [dollhouse, cut] = usePreference('dollhouse', false),
    [auto, toggleAuto] = usePreference('focus', false);
  const [focus, setFocus] = useState<Focus>();
  const walls = useStore((s) => s.walls),
    selected = useStore((s) => s.selectedPlacementId);
  const placements = useStore((s) => s.placements),
    art = useStore((s) => s.artworks);
  const floor = useStore((s) => s.activeFloor);
  const picked = useStore((s) => s.selectedObjectId);
  const hanging = useStore((s) => s.activeArtworkId);
  useEffect(() => {
    setFocus(undefined);
    edit(false);
    status('');
  }, [floor, previewMode]);
  useEffect(() => {
    if (hanging) {
      edit(false);
      setFocus(undefined);
      status('');
    }
  }, [hanging]);
  useEffect(() => {
    if (!auto || previewMode !== '3d' || !galleryId) return;
    return useStore.subscribe((next, prev) => {
      if (
        next.activeFloor !== prev.activeFloor ||
        next.past === prev.past ||
        next.future.length ||
        next.past.length === 0
      )
        return;
      const art = next.placements.find(
        (p) => next.walls[p.wallId] && !prev.placements.some((a) => a.id === p.id),
      );
      const object = next.experience?.objects.find(
        (o) =>
          !o.hidden &&
          o.floor === next.activeFloor &&
          !prev.experience?.objects.some((a) => a.id === o.id),
      );
      if (art || object) setFocus({ id: (art ?? object)!.id });
    });
  }, [auto, previewMode, galleryId]);
  const [clean, hide] = useState(false);
  const approach = useCallback((id: string) => {
    const state = useStore.getState();
    if (state.placements.some((p) => p.id === id)) state.selectPlacement(id);
    else state.selectObject(id);
    setFocus({ id });
  }, []);
  useEffect(() => {
    if (!request) return;
    edit(true);
    hide(false);
    approach(request.id);
    status(request.message);
    viewport.current?.scrollIntoView({ block: 'nearest' });
  }, [request, approach]);
  useEffect(() => {
    if (!editing || (!selected && !picked)) return;
    function key(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        isTyping(e) ||
        document.querySelector('dialog[open],canvas[data-dragging]')
      )
        return;
      if (e.key.toLowerCase() === 'f') setFocus({ id: (selected ?? picked)! });
      if (selected && e.key === 'Delete') useStore.getState().removePlacement(selected!);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [editing, selected, picked]);
  const [walking, setWalking] = useState(false);
  const arrange = useMemo(() => (editing ? { snap, status } : undefined), [editing, snap]);
  const [size, setSize] = useState({ width: 640, height: 440 });
  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({
        width: Math.max(1, Math.floor(entry.contentRect.width)),
        height: Math.max(1, Math.floor(entry.contentRect.height)),
      });
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

  const wide = size.width >= 600;
  const dual = !!galleryId && wide && split && previewMode === '3d';
  const cameraKey = 'views.' + galleryId + '.' + floor;
  return (
    <section
      className="preview-panel"
      aria-label="Gallery preview"
      data-clean={clean}
      data-arranging={editing}
    >
      <div className="preview-heading">
        <div>
          <span className="status-dot" />
          <h2 aria-live="polite">{activePreset?.name ?? 'Your generated gallery'}</h2>
        </div>
        <div>
          {clean && <button onClick={() => hide(false)}>Restore panels</button>}
          <span className="preview-mode-label">
            {previewMode === '3d' ? (focus?.view ?? 'Perspective') + ' / 3D' : 'Floor plan / 2D'}
          </span>
          <button
            type="button"
            className="play-gallery-button"
            onClick={() => setWalking(true)}
            disabled={!valid}
            title={valid ? undefined : 'Choose a clear entrance in the floor plan'}
            aria-haspopup="dialog"
          >
            <PlayIcon /> Play
          </button>
        </div>
      </div>
      <FloorPicker manage={showMaterials} />
      {galleryName !== undefined && previewMode === '3d' && (
        <div className="arrange-bar">
          <button
            aria-pressed={editing}
            onClick={() => {
              edit(!editing);
              status('');
              if (useStore.getState().activeArtworkId) useStore.getState().chooseArtwork(null);
            }}
          >
            {editing ? 'Done editing' : 'Edit in 3D'}
          </button>
          <CameraMenu
            key={cameraKey}
            storageKey={cameraKey}
            controls={controls}
            focus={focus}
            go={setFocus}
            auto={auto}
            toggle={toggleAuto}
          />
          {editing && <DecorateMenu status={status} />}
          <button
            title="Remove camera-facing outer walls in this preview"
            aria-pressed={dollhouse}
            onClick={() => cut(!dollhouse)}
          >
            Dollhouse
          </button>
          {wide && (
            <button aria-pressed={dual} onClick={() => splitView(!split)}>
              Split view
            </button>
          )}
          {editing && (
            <>
              <select
                aria-label="Focus artwork"
                value={selected ?? ''}
                onChange={(e) => {
                  const id = e.target.value;
                  useStore.getState().selectPlacement(id || null);
                  setFocus({ id });
                  status('');
                }}
              >
                <option value="">All artworks</option>
                {placements
                  .filter((p) => walls[p.wallId])
                  .map((p, i) => (
                    <option key={p.id} value={p.id}>
                      {i + 1}. {art[p.artworkId]?.title ?? 'Artwork'}
                    </option>
                  ))}
              </select>
              <button disabled={!selected} onClick={() => setFocus({ id: selected! })}>
                Face artwork
              </button>
              <button onClick={() => setFocus({ id: '' })}>Overview</button>
              <label>
                <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />{' '}
                Snap
              </label>
              <small role="status">
                {message ||
                  'Drag to move · Alt-drag to copy · Double-click to approach · Blue corners resize art.'}
              </small>
            </>
          )}
        </div>
      )}
      <div className="canvas-stage">
        <div className="stage-label">
          <span className="stage-cross" aria-hidden="true">
            +
          </span>{' '}
          {width} × {height} m <span className="stage-area">/ {width * height} m²</span>
        </div>
        <div
          ref={viewport}
          className={'canvas-viewport' + (dual ? ' split' : '')}
          tabIndex={galleryName === undefined ? undefined : 0}
          aria-label="Gallery canvas"
          onPointerDownCapture={() => viewport.current?.focus({ preventScroll: true })}
          onKeyDown={(e) => {
            if (
              e.target !== viewport.current ||
              e.shiftKey ||
              e.ctrlKey ||
              e.metaKey ||
              galleryName === undefined
            )
              return;
            if (e.key === 'Tab' || (clean && e.key === 'Escape')) {
              e.preventDefault();
              hide(!clean);
              if (clean) viewport.current.blur();
            }
          }}
        >
          {(previewMode === '2d' || dual) && (
            <Preview2d
              viewportWidth={dual ? Math.floor(size.width / 2) : size.width}
              viewportHeight={size.height}
            />
          )}
          {previewMode === '3d' && (
            <Preview3d
              dark={dark}
              controls={controls}
              dollhouse={!!galleryId && dollhouse}
              paused={walking}
              arrange={arrange}
              approach={galleryId ? approach : undefined}
              focus={focus}
            />
          )}
        </div>
        <div className="stage-caption">
          <span>
            {previewMode === '3d'
              ? editing
                ? 'Alt-drag to copy · Shift for precision · Esc to cancel'
                : galleryId
                ? 'Drag to orbit · Space to pan · Tab for panels'
                : 'Drag to orbit · Scroll to zoom'
              : 'Your gallery, from above'}
          </span>
          <span className="orientation-marker" aria-hidden="true">
            N ↑
          </span>
        </div>
      </div>
      {showMaterials && (
        <>
          <TextureSelector />
          <FloorTextureSelector />
        </>
      )}
      {walking && (
        <EditorWalk
          name={galleryName ?? activePreset?.name ?? 'Your generated gallery'}
          onExit={() => setWalking(false)}
        />
      )}
    </section>
  );
}
