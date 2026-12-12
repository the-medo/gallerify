import { worksInScene } from '../../lib/publication.ts';
import { floorsOf } from '../../utils/floors.ts';
import { floorTextureMap, wallTextureMap } from '../../utils/textures.ts';
import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { Canvas, useLoader, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { TextureLoader, PerspectiveCamera, Vector3 } from 'three';
import type { ExhibitionScene, PublicationStatus } from '../../lib/publication.ts';
import type { DisplayArtwork } from '../../lib/artwork.ts';
import type { Viewpoint } from '../../lib/studio.ts';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { galleries, galleryError } from '../../lib/gallery-client.ts';
import { anchorKey, navigation } from '../../utils/navigation.ts';
import { tourLeg } from '../../utils/tour.ts';
import {
  cameraView,
  beginCapture,
  imageBlob,
  recordingType,
  recordTour,
  type CaptureSource,
} from '../../utils/capture.ts';
import GalleryScene from '../Canvas/3D/GalleryScene.tsx';

class CaptureBoundary extends Component<{ children: ReactNode; failed: () => void }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch() {
    this.props.failed();
  }
  render() {
    return this.state.error ? null : this.props.children;
  }
}
function CaptureRig({
  onReady,
  view,
}: {
  onReady: (value: CaptureSource | null) => void;
  view: Viewpoint;
}) {
  const { gl, scene, camera } = useThree();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  useEffect(() => {
    if (camera instanceof PerspectiveCamera) onReady({ gl, scene, camera });
    return () => onReady(null);
  }, [gl, scene, camera, onReady]);
  useEffect(() => {
    camera.position.set(view.x, view.y, view.z);
    camera.rotation.set(view.pitch, view.yaw, 0, 'YXZ');
    controls.current?.target
      .copy(camera.position)
      .add(camera.getWorldDirection(new Vector3()).multiplyScalar(2));
    controls.current?.update();
  }, [camera, view]);
  return <OrbitControls ref={controls} enableDamping={false} />;
}
const formats = { Landscape: [1600, 900], Square: [1200, 1200], Portrait: [1080, 1440] } as const;
function Capture({
  scene,
  artworks,
  slug,
  name,
  artist,
  draft,
}: {
  scene: ExhibitionScene;
  artworks: Record<string, DisplayArtwork>;
  slug?: string;
  name: string;
  artist: string;
  draft: boolean;
}) {
  const s = useStore();
  const nav = useMemo(() => navigation(scene), [scene]);
  const [source, setSource] = useState<CaptureSource | null>(null),
    [attempt, setAttempt] = useState(0),
    [renderFailed, setRenderFailed] = useState(false);
  const [loaded, setLoaded] = useState<Record<string, 'loading' | 'ready' | 'failed'>>({});
  const onMedia = useCallback((id: string, ready: boolean, failed = false) => {
    const value = ready ? 'ready' : failed ? 'failed' : 'loading';
    setLoaded((old) => (old[id] === value ? old : { ...old, [id]: value }));
  }, []);
  function retryAssets() {
    for (const floor of floorsOf(scene)) {
      for (const id of [
        floor.floorTextureId,
        ...(floor.roomFinishes ?? []).map((r) => r.textureId),
      ])
        useLoader.clear(TextureLoader, floorTextureMap[id] ?? floorTextureMap['1']!);
    }
    for (const wall of floorsOf(scene).flatMap((f) => f.walls)) {
      const textures = [{ textureId: wall.textureId }, wall.front, wall.back].map(
        (f) => wallTextureMap[f && 'textureId' in f ? f.textureId : wall.textureId]!,
      );
      useLoader.clear(TextureLoader, textures);
    }
    setLoaded({});
    setRenderFailed(false);
    setAttempt((n) => n + 1);
  }
  const [view, setView] = useState<Viewpoint>({ ...nav.entrance, y: 1.6, pitch: 0, yaw: 0 });
  const [selected, setSelected] = useState(0),
    [shape, setShape] = useState<keyof typeof formats>('Landscape');
  const [credit, setCredit] = useState(artist);
  const [title, setTitle] = useState(''),
    [labels, setLabels] = useState(false),
    [imageType, setImageType] = useState('image/png'),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0);
  const [message, setMessage] = useState(''),
    [download, setDownload] = useState<{ url: string; name: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(
    () => () => {
      if (download) URL.revokeObjectURL(download.url);
    },
    [download],
  );
  const tour = scene.tour ?? [],
    stop = tour[selected],
    mime = recordingType();
  const ready =
    !!source &&
    !renderFailed &&
    worksInScene(scene).every((p) => loaded[p.id] === 'ready' && artworks[p.artworkId]) &&
    (!scene.experience?.atmosphere?.panorama || loaded.panorama === 'ready') &&
    (scene.experience?.objects ?? []).every(
      (o) => o.hidden || !o.modelId || loaded[o.id] === 'ready',
    );
  async function capture(mode: 'image' | 'video' | 'cover') {
    if (!source || !ready || busy) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setProgress(0);
    setMessage('');
    setDownload(null);
    let session: ReturnType<typeof beginCapture> | undefined;
    try {
      await document.fonts.ready;
      if (controller.signal.aborted) throw new Error('Export cancelled.');
      const canvas = document.createElement('canvas');
      const size = formats[shape];
      const scale = mode === 'video' ? Math.min(1, 960 / Math.max(...size)) : 1;
      canvas.width = mode === 'cover' ? 1200 : Math.round(size[0] * scale);
      canvas.height = mode === 'cover' ? 630 : Math.round(size[1] * scale);
      const text = labels ? [name, credit].filter(Boolean).join(' · ') : '';
      session = beginCapture(source, canvas, text);
      const { draw } = session;
      let blob: Blob;
      if (mode === 'video') {
        const views = tour.map((st) => nav.stopView(st));
        if (!mime || !views.length || views.some((v) => !v))
          throw new Error('Create a tour with reachable stops before recording.');
        let prior: Viewpoint = { ...nav.entrance, y: 1.6, pitch: 0, yaw: 0 };
        let total = 0;
        const sequence = views.map((v, i) => {
          const route = nav.path(prior, v!);
          if (!route) throw new Error('A tour stop is unreachable.');
          const leg = tourLeg(prior, v!, route),
            begin = total;
          total += leg.duration + tour[i].seconds;
          prior = v!;
          return { begin, end: total, leg };
        });
        const duration = Math.min(30, total);
        blob = await recordTour(
          canvas,
          duration,
          (t) => {
            const time = (t * total) / duration;
            const entry = sequence.find((e) => e.end >= time) ?? sequence[sequence.length - 1];
            draw(entry.leg.sample(time - entry.begin));
            setProgress(Math.round((t / duration) * 100));
          },
          mime,
          controller.signal,
        );
      } else {
        draw(cameraView(source.camera));
        if (mode === 'cover') {
          let jpeg = canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
          if (jpeg.length > 600000) jpeg = canvas.toDataURL('image/jpeg', 0.55).split(',')[1];
          if (jpeg.length > 600000) throw new Error('Cover is too large. Choose a simpler view.');
          s.edit('Set exhibition cover', { cover: { id: crypto.randomUUID(), jpeg } });
          setMessage('Cover saved to draft. Publish changes to share it.');
          return;
        }
        blob = await imageBlob(canvas, imageType);
      }
      if (controller.signal.aborted) return;
      const extension =
        mode === 'image'
          ? imageType === 'image/png'
            ? 'png'
            : 'jpg'
          : blob.type.includes('mp4')
          ? 'mp4'
          : 'webm';
      const file = {
        url: URL.createObjectURL(blob),
        name:
          (name.replace(/[^\p{L}\p{N}_ -]/gu, '').trim() || 'Gallery') +
          '-' +
          (draft ? 'draft' : 'published') +
          '.' +
          extension,
      };
      setDownload(file);
      const a = document.createElement('a');
      a.href = file.url;
      a.download = file.name;
      a.click();
      setMessage('Export ready.');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Capture failed. Retry after checking the images.',
      );
    } finally {
      session?.restore();
      abort.current = null;
      setBusy(false);
    }
  }
  const currentStop = stop && scene.placements.find((p) => p.id === stop.placementId);
  return (
    <section className="studio-section">
      <div
        className="capture-preview"
        style={{
          aspectRatio: formats[shape][0] + '/' + formats[shape][1],
          width: 'min(100%,680px,' + (52 * formats[shape][0]) / formats[shape][1] + 'dvh)',
        }}
      >
        <CaptureBoundary key={attempt} failed={() => setRenderFailed(true)}>
          <Canvas
            frameloop={busy ? 'never' : 'always'}
            camera={{ fov: 60, near: 0.05, far: 250 }}
            shadows
          >
            <Suspense fallback={null}>
              <GalleryScene
                setup={scene}
                artist={artist}
                artworks={artworks}
                slug={slug}
                onMedia={onMedia}
              />
              <CaptureRig view={view} onReady={setSource} />
            </Suspense>
          </Canvas>
        </CaptureBoundary>
      </div>
      {!ready && (
        <p role="status">
          {renderFailed
            ? '3D capture is unavailable.'
            : scene.experience?.objects.some((o) => o.modelId && loaded[o.id] === 'failed')
            ? 'A 3D model failed to load.'
            : Object.values(loaded).includes('failed')
            ? 'An artwork image failed to load.'
            : 'Waiting for textures, artwork and models…'}{' '}
          <button onClick={retryAssets}>Retry loading</button>
        </p>
      )}
      <fieldset disabled={busy}>
        <legend>Camera</legend>
        <div className="studio-controls">
          <button onClick={() => setView({ ...nav.entrance, y: 1.6, yaw: 0, pitch: 0 })}>
            Entrance view
          </button>
          <button
            onClick={() => {
              const d = Math.max(scene.dimensions.width, scene.dimensions.height);
              setView({ x: d, y: d, z: d, yaw: Math.PI / 4, pitch: -0.61 });
            }}
          >
            Overview
          </button>
          {tour.length > 0 && (
            <>
              <label>
                Tour viewpoint
                <select value={selected} onChange={(e) => setSelected(Number(e.target.value))}>
                  {tour.map((st, i) => (
                    <option key={i} value={i}>
                      {i + 1}.{' '}
                      {st.caption ||
                        artworks[
                          worksInScene(scene).find((p) => p.id === st.placementId)?.artworkId ?? ''
                        ]?.title}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => {
                  const v = stop && nav.workView(stop.placementId);
                  if (v) setView(v);
                  else setMessage('This stop needs a reachable artwork.');
                }}
              >
                Look at stop
              </button>
              {draft && (
                <button
                  disabled={!source || !stop}
                  onClick={() => {
                    const v = cameraView(source!.camera);
                    if (!nav.workView(stop!.placementId, v)) {
                      setMessage('Choose a reachable view facing the artwork.');
                      return;
                    }
                    s.edit('Capture tour viewpoint', {
                      tour: tour.map((st, i) =>
                        i === selected
                          ? {
                              ...st,
                              view: v,
                              anchor: currentStop ? anchorKey(scene, currentStop) : undefined,
                            }
                          : st,
                      ),
                    });
                    setMessage('Tour viewpoint saved.');
                  }}
                >
                  Use camera for stop
                </button>
              )}
            </>
          )}
          {draft && (
            <>
              <label>
                View name
                <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <button
                disabled={!source || !title.trim() || (s.viewpoints?.length ?? 0) >= 30}
                onClick={() => {
                  s.edit('Save viewpoint', {
                    viewpoints: [
                      ...(s.viewpoints ?? []),
                      {
                        id: crypto.randomUUID(),
                        name: title.trim(),
                        view: cameraView(source!.camera),
                      },
                    ],
                  });
                  setTitle('');
                }}
              >
                Save viewpoint
              </button>
            </>
          )}
          {s.viewpoints?.map((v) => (
            <button key={v.id} onClick={() => setView({ ...v.view })}>
              {v.name}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Export settings</legend>
        <div className="studio-controls">
          <label>
            Composition
            <select
              value={shape}
              onChange={(e) => setShape(e.target.value as keyof typeof formats)}
            >
              {Object.keys(formats).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Image format
            <select value={imageType} onChange={(e) => setImageType(e.target.value)}>
              <option value="image/png">PNG</option>
              <option value="image/jpeg">JPEG</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} />
            Include exhibition title and artist
          </label>
          {labels && (
            <label>
              Artist credit
              <input maxLength={120} value={credit} onChange={(e) => setCredit(e.target.value)} />
            </label>
          )}
          <button disabled={!ready} onClick={() => void capture('image')}>
            Export image
          </button>
          {draft && (
            <button disabled={!ready} onClick={() => void capture('cover')}>
              Use as exhibition cover
            </button>
          )}
          {mime ? (
            <button
              title="Up to 30 seconds, 960 pixels on the longest side"
              disabled={!ready || !tour.length}
              onClick={() => void capture('video')}
            >
              Record tour ({mime.includes('mp4') ? 'MP4' : 'WebM'})
            </button>
          ) : (
            <span>Video recording is unavailable in this browser.</span>
          )}
        </div>
      </fieldset>
      {busy && (
        <div className="record-progress" role="status">
          <span>Exporting {progress}%</span>
          <button onClick={() => abort.current?.abort()}>Cancel recording</button>
        </div>
      )}
      <p role="status">
        {message}{' '}
        {download && (
          <a href={download.url} download={download.name}>
            Download {download.name}
          </a>
        )}
      </p>
    </section>
  );
}
export default function ExportEditor({ galleryId, name }: { galleryId: string; name: string }) {
  const state = useStore(),
    scene = useMemo(() => gallerySetupFrom(state), [state]);
  const [publication, setPublication] = useState<PublicationStatus | null>(null);
  const [live, setLive] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    galleries
      .publication(galleryId, abort.signal)
      .then(setPublication)
      .catch((e) => {
        if (!abort.signal.aborted) setError(galleryError(e));
      });
    return () => abort.abort();
  }, [galleryId]);
  const exhibit = live ? publication?.live : null;
  return (
    <>
      <label>
        Export source
        <select
          value={live ? 'live' : 'draft'}
          onChange={(e) => setLive(e.target.value === 'live')}
        >
          <option value="draft">Current draft</option>
          <option disabled={!publication?.live} value="live">
            Published exhibition
          </option>
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      <Capture
        key={String(live)}
        scene={exhibit?.scene ?? scene}
        slug={exhibit ? publication!.slug! : undefined}
        artworks={
          exhibit ? Object.fromEntries(exhibit.artworks.map((a) => [a.id, a])) : state.artworks
        }
        name={exhibit?.details.title ?? name}
        artist={publication?.details?.artist ?? ''}
        draft={!live}
      />
    </>
  );
}
