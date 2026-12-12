import { worksInScene } from '../../lib/publication.ts';
import { useCinema } from './useCinema.ts';
import type { Viewpoint } from '../../lib/studio.ts';
import { eyeAt, floorName } from '../../utils/floors.ts';
import { navigation } from '../../utils/navigation.ts';
import { Suspense, useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { Canvas, events } from '@react-three/fiber';
import { Cross2Icon, ResetIcon } from '@radix-ui/react-icons';
import type { ExhibitionScene } from '../../lib/publication.ts';
import type { DisplayArtwork } from '../../lib/artwork.ts';
import GalleryScene from '../Canvas/3D/GalleryScene.tsx';
import ArtworkInspection from '../Artwork/ArtworkInspection.tsx';
import WalkingCamera from './WalkingCamera.tsx';
import type { WalkDirection } from './WalkingCamera.tsx';
import WalkGuide from './WalkGuide.tsx';
import './walking.css';

const directions: { direction: WalkDirection; label: string; symbol: string }[] = [
  { direction: 'forward', label: 'Walk forward', symbol: '↑' },
  { direction: 'left', label: 'Walk left', symbol: '←' },
  { direction: 'backward', label: 'Walk backward', symbol: '↓' },
  { direction: 'right', label: 'Walk right', symbol: '→' },
];

export default function GalleryWalk({
  name,
  startId,
  artist,
  setup,
  artworks,
  slug,
  onExit,
}: {
  name: string;
  startId?: string;
  artist?: string;
  setup: ExhibitionScene;
  artworks: Record<string, DisplayArtwork>;
  slug?: string;
  onExit: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const exitButton = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const input = useRef(new Set<WalkDirection>());
  const [labels, setLabels] = useState(setup.experience?.labels ?? setup.schemaVersion >= 5);
  const [notice, setNotice] = useState('');
  const [inspectedPlacement, setInspectedPlacement] = useState<string>();
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const inspected = inspectedId ? artworks[inspectedId] : undefined;

  const [restart, setRestart] = useState(0);
  const [ready, setReady] = useState(false);
  const [mouseLook, setMouseLook] = useState(false);
  const [mouseLookError, setMouseLookError] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  const nav = useMemo(() => navigation(setup), [setup]);
  const works = useMemo(() => worksInScene(setup), [setup]);
  const startAt = useMemo(() => {
    return startId ? nav.workView(startId) : null;
  }, [nav, startId]);
  // Start at the requested viewpoint even while room textures are loading.
  const cameraOptions = useMemo(() => {
    const initial = startAt ?? { ...nav.entrance, y: 1.6, pitch: 0, yaw: 0 };
    return {
      fov: 70,
      near: 0.05,
      far: 150,
      position: [initial.x, initial.y, initial.z] as [number, number, number],
      rotation: [initial.pitch, initial.yaw, 0, 'YXZ'] as [number, number, number, 'YXZ'],
    };
  }, [startAt, nav]);
  const [floor, setFloor] = useState(() => (startAt ? nav.levelAt(startAt) : 0));
  const pose = useRef<Viewpoint>(startAt ?? { ...nav.entrance, y: 1.6, yaw: 0, pitch: 0 });
  const [destination, setDestination] = useState<Viewpoint | null>(null);
  const [stop, setStop] = useState<number | null>(null);
  const [running, setRunning] = useState(false),
    [arrived, setArrived] = useState(false);
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const stops = setup.tour ?? [];
  const screen = useCinema(dialog, ready, running, !!inspected);
  const current = stop === null ? null : stops[stop];
  const caption =
    current &&
    (current.caption ||
      artworks[works.find((p) => p.id === current.placementId)?.artworkId ?? '']?.title);
  const view = useMemo(() => (current ? nav.stopView(current) : null), [nav, current]);
  const pause = useCallback(() => {
    setRunning(false);
    setDestination(null);
  }, []);
  const arrive = useCallback(() => {
    setArrived(true);
    setDestination(null);
  }, []);
  const walkTo = (target: Viewpoint | null) => {
    if (!target || !nav.path(pose.current, target)) {
      setNotice('Choose a clear, reachable spot.');
      return;
    }
    setNotice('');
    setStop(null);
    setRunning(false);
    setInspectedId(null);
    setDestination({ ...target });
    canvas.current?.focus({ preventScroll: true });
  };
  const walkToWork = (id?: string) => {
    if (id) walkTo(nav.workView(id));
  };
  const walkToFloor = (point: { x: number; z: number }, level: number) =>
    walkTo({ ...point, y: eyeAt(nav.elevations[level]), yaw: pose.current.yaw, pitch: 0 });
  const jump = (index: number) => {
    setDestination(null);
    setStop(index);
    setArrived(false);
    setRunning(true);
  };
  useEffect(() => {
    if (!current || stop === null || !running || !arrived) return;
    const timer = window.setTimeout(() => {
      if (stop + 1 < stops.length) {
        setArrived(false);
        setStop(stop + 1);
      } else {
        setRunning(false);
        setStop(null);
      }
    }, current.seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [current, stop, running, arrived, stops.length]);
  useEffect(() => {
    const modal = dialog.current!;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modal.showModal();
    exitButton.current?.focus();
    const onLockChange = () => setMouseLook(document.pointerLockElement === canvas.current);
    const onLockError = () => setMouseLookError(true);
    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('pointerlockerror', onLockError);
    return () => {
      if (document.pointerLockElement === canvas.current) document.exitPointerLock();
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('pointerlockerror', onLockError);
      document.body.style.overflow = previousOverflow;
      modal.close();
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  const enableMouseLook = async () => {
    setMouseLookError(false);
    try {
      if (!canvas.current?.requestPointerLock) throw new Error('Mouse capture unavailable');
      await canvas.current.requestPointerLock();
    } catch {
      setMouseLookError(true);
    }
  };

  return (
    <dialog
      className={
        'gallery-walk' + (screen.hidden ? ' controls-hidden' : '') + (running ? ' touring' : '')
      }
      ref={dialog}
      aria-labelledby="walk-title"
      aria-describedby="walk-instructions"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onExit();
      }}
    >
      <div className="walk-scene" aria-label="First-person gallery view">
        <Canvas
          events={(state) => ({
            ...events(state),
            compute(event, state) {
              if (document.pointerLockElement === state.gl.domElement) state.pointer.set(0, 0);
              else
                state.pointer.set(
                  (event.offsetX / state.size.width) * 2 - 1,
                  -(event.offsetY / state.size.height) * 2 + 1,
                );
              state.raycaster.setFromCamera(state.pointer, state.camera);
            },
          })}
          shadows
          camera={cameraOptions}
          dpr={[1, 2]}
          onCreated={({ gl }) => {
            canvas.current = gl.domElement;
            canvas.current.tabIndex = -1;
          }}
        >
          <Suspense fallback={null}>
            <GalleryScene
              slug={slug}
              showLabels={labels}
              artist={artist}
              onFloorClick={walkToFloor}
              setup={setup}
              artworks={artworks}
              onArtworkClick={(id) => {
                const placement = works.find((item) => item.id === id);
                if (placement) {
                  pause();
                  setInspectedPlacement(placement.id);
                  setInspectedId(placement.artworkId);
                }
              }}
            />
            <WalkingCamera
              setup={setup}
              nav={nav}
              startAt={startAt}
              pose={pose}
              onFloor={setFloor}
              tourView={destination ?? (running ? view : null)}
              reduced={reduced}
              onArrive={arrive}
              onManual={pause}
              input={input}
              restart={restart}
              onReady={onReady}
              enabled={!inspected}
            />
          </Suspense>
        </Canvas>
      </div>

      <div className="walk-overlay">
        <header className="walk-toolbar">
          <div className="walk-title">
            <span className="status-dot" />
            <div>
              <span className="walk-eyebrow">
                {setup.upperFloors?.length
                  ? floorName(floor)
                  : slug
                  ? 'Exhibition'
                  : 'Inside your gallery'}
              </span>
              <h2 id="walk-title">{name}</h2>
            </div>
          </div>
          <div className="walk-actions">
            <button
              type="button"
              aria-pressed={screen.cinema}
              title="Automatically hide controls when idle. Press H to toggle controls."
              onClick={() => screen.setCinema(!screen.cinema)}
            >
              Cinema
            </button>
            {document.fullscreenEnabled && (
              <button type="button" onClick={screen.toggle}>
                {screen.fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              </button>
            )}
            {screen.error && <span role="status">{screen.error}</span>}
            {nav.plans.length > 1 && (
              <select
                aria-label="Visit floor"
                value={floor}
                disabled={!ready}
                onChange={(e) => {
                  const i = Number(e.target.value);
                  pause();
                  setStop(null);
                  const landing = nav.plans[i].entrance;
                  const plan = i ? setup.upperFloors![i - 1] : setup;
                  const wallIds = new Set(plan.walls.map((w) => w.id));
                  const view = [
                    ...setup.placements.filter((p) => wallIds.has(p.wallId)),
                    ...(setup.experience?.objects ?? []).filter(
                      (o) => o.artworkId && o.floor === i,
                    ),
                  ]
                    .map((p) => nav.workView(p.id))
                    .filter((v): v is Viewpoint => !!v)
                    .sort(
                      (a, b) =>
                        Math.hypot(a.x - landing.x, a.z - landing.z) -
                        Math.hypot(b.x - landing.x, b.z - landing.z),
                    )[0];
                  setDestination(
                    view ?? {
                      ...landing,
                      y: eyeAt(nav.elevations[i]),
                      yaw: Math.atan2(landing.x, landing.z),
                      pitch: 0,
                    },
                  );
                  canvas.current?.focus({ preventScroll: true });
                }}
              >
                {nav.plans.map((_, i) => (
                  <option key={i} value={i} disabled={!nav.connected[i]}>
                    {floorName(i)}
                  </option>
                ))}
              </select>
            )}
            {works.length > 0 && (
              <select
                aria-label="Inspect artwork"
                value=""
                onChange={(event) => {
                  pause();
                  setInspectedPlacement(works.find((p) => p.artworkId === event.target.value)?.id);
                  setInspectedId(event.target.value);
                }}
              >
                <option value="">Inspect artwork…</option>
                {Array.from(new Set(works.map((item) => item.artworkId))).map((id) => (
                  <option value={id} key={id} disabled={!artworks[id]}>
                    {artworks[id]?.title ?? 'Artwork unavailable'}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="walk-restart"
              onClick={() => {
                pause();
                setStop(null);
                setRestart((value) => value + 1);
              }}
              disabled={!ready}
            >
              <ResetIcon /> Back to entrance
            </button>
            <button type="button" onClick={onExit} ref={exitButton}>
              <Cross2Icon /> Exit
            </button>
          </div>
        </header>

        <WalkGuide
          setup={setup}
          floor={floor}
          pose={pose}
          labels={labels}
          setLabels={setLabels}
          onArt={walkToWork}
          onPoint={(p) =>
            walkToFloor(
              { x: p.x - setup.dimensions.width / 2, z: p.z - setup.dimensions.height / 2 },
              floor,
            )
          }
          notice={notice}
          clear={() => setNotice('')}
        />
        {stops.length > 0 && (
          <aside className="tour-controls">
            {stop === null ? (
              <button
                disabled={!ready || !stops.every((s) => nav.stopView(s))}
                onClick={() => jump(0)}
              >
                Start tour
              </button>
            ) : (
              <>
                <span aria-live="polite">
                  {stop + 1} / {stops.length} · {caption}
                </span>
                <button disabled={stop === 0} onClick={() => jump(stop - 1)}>
                  Previous stop
                </button>
                <button
                  onClick={() => {
                    setArrived(false);
                    setRunning(!running);
                  }}
                >
                  {running ? 'Pause tour' : 'Resume tour'}
                </button>
                <button disabled={stop === stops.length - 1} onClick={() => jump(stop + 1)}>
                  Next stop
                </button>
                <button
                  onClick={() => {
                    pause();
                    setStop(null);
                  }}
                >
                  Exit tour
                </button>
              </>
            )}
            <label>
              <input
                type="checkbox"
                checked={reduced}
                onChange={(e) => setReduced(e.target.checked)}
              />
              Reduced motion
            </label>
          </aside>
        )}
      </div>
      {screen.hidden && running && arrived && caption && (
        <div className="cinema-caption">
          <small>
            {(stop ?? 0) + 1} / {stops.length}
          </small>
          {caption}
        </div>
      )}
      {screen.hidden && (
        <button className="cinema-reveal" aria-label="Show controls" onClick={screen.wake}>
          •••
        </button>
      )}
      {!ready && (
        <div className="walk-loading" role="status">
          Opening gallery…
        </div>
      )}
      {ready && <div className="walk-crosshair" aria-hidden="true" />}

      <footer className="walk-help" id="walk-instructions">
        <p className="walk-desktop-help">
          <strong>WASD / arrows</strong> to walk <span>·</span> Drag to look <span>·</span> Q / E to
          turn
        </p>
        <p className="walk-touch-help">Hold an arrow to walk. Drag the view to look around.</p>
        <div className="walk-mouse-help">
          <button type="button" disabled={!ready || mouseLook} onClick={enableMouseLook}>
            {mouseLook ? 'Mouse look on · Esc to release' : 'Enable mouse look'}
          </button>
          <span role="status">
            {mouseLookError
              ? 'Mouse capture unavailable. Drag to look instead.'
              : 'Explore at your own pace.'}
          </span>
        </div>
      </footer>

      <div className="walk-touch-controls" role="group" aria-label="Walking controls">
        {directions.map(({ direction, label, symbol }) => (
          <button
            key={direction}
            type="button"
            className={`walk-${direction}`}
            aria-label={label}
            disabled={!ready}
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              input.current.add(direction);
            }}
            onPointerUp={() => input.current.delete(direction)}
            onPointerCancel={() => input.current.delete(direction)}
            onLostPointerCapture={() => input.current.delete(direction)}
          >
            {symbol}
          </button>
        ))}
      </div>
      {inspected && (
        <ArtworkInspection
          slug={slug}
          key={inspected.id}
          artist={setup.experience?.artist || artist}
          placementId={inspectedPlacement}
          onVisit={() => walkToWork(inspectedPlacement)}
          artwork={inspected}
          onClose={() => setInspectedId(null)}
        />
      )}
    </dialog>
  );
}
