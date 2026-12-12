import { Plane, Vector3 } from 'three';
import { Suspense, useMemo, useState, useLayoutEffect, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import type { ComponentRef } from 'react';
import type { GallerySetup } from '../../lib/gallery.ts';
import { useStore } from '../../store/store.ts';
import { ceilingHeight, floorsOf, type FloorRoom, type Rect } from '../../utils/floors.ts';
import type { WalkPosition } from '../../utils/walking.ts';
import GalleryScene from '../Canvas/3D/GalleryScene.tsx';

export type View = 'Inside' | 'Above' | 'Ceiling' | 'Outdoors';
type CameraProps = {
  view: View;
  target: WalkPosition;
  bounds?: Rect;
  isolate?: FloorRoom;
  width: number;
  height: number;
  top: number;
};
// Each floor cell clips a separate draw of the same scene. Retaining the
// depth buffer between draws keeps alcoves and L-shaped rooms continuous.
function IsolatedRoom({ room, width, height }: { room: FloorRoom; width: number; height: number }) {
  const clips = useMemo(
    () =>
      room.areas.map((area) => {
        const left = area.x - width / 2,
          back = area.z - height / 2;
        return [
          new Plane(new Vector3(1, 0, 0), -left + 0.14),
          new Plane(new Vector3(-1, 0, 0), left + area.width + 0.14),
          new Plane(new Vector3(0, 0, 1), -back + 0.14),
          new Plane(new Vector3(0, 0, -1), back + area.depth + 0.14),
        ];
      }),
    [room, width, height],
  );
  useFrame(({ gl, scene, camera }) => {
    const { autoClear, clippingPlanes } = gl;
    const background = scene.background;
    try {
      for (const planes of clips) {
        gl.clippingPlanes = planes;
        gl.render(scene, camera);
        gl.autoClear = false;
        scene.background = null;
      }
    } finally {
      gl.clippingPlanes = clippingPlanes;
      gl.autoClear = autoClear;
      scene.background = background;
    }
  }, 1);
  return null;
}
function Lens({ view, target: { x, z }, bounds, width, height, top, isolate }: CameraProps) {
  const orbit = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    if (view === 'Outdoors') {
      camera.position.set(0, 1.65, -height / 2 - 0.65);
      orbit.current?.target.set(0, 1.6, -height / 2 - 2.5);
      orbit.current?.update();
      invalidate();
      return;
    }
    const fit = isolate && bounds && view === 'Above' ? bounds : undefined;
    const a = (fit ? fit.x + fit.width / 2 : x) - width / 2,
      b = (fit ? fit.z + fit.depth / 2 : z) - height / 2;
    const far = bounds ? bounds.z + bounds.depth - z : height - z;
    const near = bounds ? z - bounds.z : z;
    const sign = far >= near ? 1 : -1;
    const reach = Math.max(0.25, Math.min(3.35, Math.max(far, near) - 0.44));
    const offset = Math.min(
      0.83,
      Math.max(0, ((bounds ? bounds.x + bounds.width : width) - x - 0.4) * 0.45),
    );
    const above = view === 'Above',
      up = view === 'Ceiling';
    camera.position.set(
      a + (above ? 1.8 : offset),
      above
        ? Math.max(
            5.5,
            top + 3,
            isolate && bounds ? Math.max(bounds.width, bounds.depth) * 0.96 : 0,
          )
        : up
        ? 1.05
        : 1.55,
      b + sign * (above ? 2.55 : up ? Math.min(reach, 1.8) : reach),
    );
    orbit.current?.target.set(a, above ? 0 : up ? top + 0.07 : 1.06, b);
    orbit.current?.update();
    invalidate();
  }, [camera, width, height, x, z, view, top, bounds, isolate, invalidate]);
  return (
    <OrbitControls
      ref={orbit}
      makeDefault
      minDistance={0.25}
      maxDistance={45}
      enableDamping={false}
    />
  );
}
export default function InteriorPreview({
  preview,
  original,
  floor,
  focus,
  initial,
  caption,
  outdoor = false,
  isolate,
  bounds,
}: {
  preview: GallerySetup;
  original: GallerySetup;
  floor: number;
  focus: WalkPosition;
  initial: View;
  caption?: string;
  outdoor?: boolean;
  bounds?: Rect;
  isolate?: FloorRoom;
}) {
  const [view, setView] = useState<View>(initial),
    [compare, setCompare] = useState(false);
  useLayoutEffect(() => {
    setView(initial);
    setCompare(false);
  }, [initial]);
  useLayoutEffect(() => {
    if (preview === original) setCompare(false);
  }, [preview, original]);
  const artworks = useStore((s) => s.artworks);
  const scene = compare ? original : preview;
  const top = ceilingHeight(floorsOf(scene)[floor]);
  return (
    <div className="inside-preview">
      <div className="inside-canvas">
        <Canvas
          shadows
          frameloop="demand"
          dpr={[1, 1.5]}
          camera={{ fov: 66, near: 0.03, far: 200 }}
        >
          <Suspense fallback={null}>
            <GalleryScene
              hideRooflights={view === 'Above' && initial !== 'Ceiling'}
              onlyFloor={floor}
              setup={scene}
              artworks={artworks}
            />
          </Suspense>
          {isolate && (
            <IsolatedRoom
              room={isolate}
              width={scene.dimensions.width}
              height={scene.dimensions.height}
            />
          )}
          <Lens
            view={view}
            target={focus}
            bounds={bounds}
            isolate={isolate}
            top={top}
            width={scene.dimensions.width}
            height={scene.dimensions.height}
          />
        </Canvas>
        <span>{caption ?? (scene === original ? 'Current gallery' : 'Preview')}</span>
      </div>
      <div className="studio-controls inside-views">
        {(['Inside', 'Above', 'Ceiling', ...(outdoor ? ['Outdoors'] : [])] as View[]).map((v) => (
          <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>
            {v}
          </button>
        ))}
        {original !== preview && (
          <button aria-pressed={compare} onClick={() => setCompare(!compare)}>
            {compare ? 'Show preview' : 'Compare'}
          </button>
        )}
      </div>
    </div>
  );
}
