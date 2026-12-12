import { Raycaster, Vector2, Vector3, type Object3D } from 'three';
import { overhead, type Furnishing } from '../../lib/experience.ts';
import { ceilingHeight, floorsOf } from '../../utils/floors.ts';
import { modelHeight, rotationOf } from '../../utils/furnishing.ts';
import type { Focus } from './CameraMenu.tsx';
import { memo, useEffect, useRef, useState, type RefObject, useMemo } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { Canvas, useThree } from '@react-three/fiber';
import GalleryScene from '../Canvas/3D/GalleryScene.tsx';
import ArtworkDropTarget from '../Canvas/3D/ArtworkDropTarget.tsx';
import Arrange, { type ArrangeOptions } from '../Canvas/3D/Arrange.tsx';
import {
  frameLifts,
  solidFace,
  placementAtPoint,
  placementTransform,
  outerSize,
} from '../../utils/artworkGeometry.ts';
import { CameraControls, OrthographicCamera } from '@react-three/drei';
import { isTyping } from '../Studio/shortcuts.ts';
import CameraControlsImpl from 'camera-controls';

function itemCenter(o: Furnishing) {
  const scene = gallerySetupFrom(useStore.getState());
  const top = ceilingHeight(floorsOf(scene)[o.floor]);
  const half = Math.min(top, modelHeight(o) * (o.scale ?? 1)) / 2;
  return overhead(o.kind) ? top - (o.lamp?.drop ?? 0) - half : (o.lift ?? 0) + half;
}
type CameraProps = {
  approach?: (id: string) => void;
  focus?: Focus;
  controls: RefObject<CameraControlsImpl>;
  dollhouse: boolean;
};
function RoomCamera({
  focus,
  approach,
  controls,
  dollhouse,
  onCut,
}: CameraProps & { onCut: (mask: number) => void }) {
  const camera = useThree((s) => s.camera);
  const orthographic = camera.type === 'OrthographicCamera';
  const view = focus?.view ?? 'Perspective';
  const last = useRef(0);
  const previousView = useRef<{
    focus?: Focus;
    width: number;
    height: number;
    camera: typeof camera;
    eye: Vector3;
    zoom: number;
  }>();
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const size = useThree((state) => state.size);
  const canvas = useThree((s) => s.gl.domElement);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (!approach) return;
    const ray = new Raycaster();
    function visit(e: MouseEvent) {
      if (e.button || canvas.dataset.dragging || useStore.getState().activeArtworkId) return;
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new Vector2(
          (2 * (e.clientX - r.left)) / r.width - 1,
          1 - (2 * (e.clientY - r.top)) / r.height,
        ),
        camera,
      );
      let node: Object3D | null = ray.intersectObjects(scene.children, true)[0]?.object;
      while (node) {
        const id = node.userData.placement ?? node.userData.furnishing ?? node.userData.plaque;
        if (id) {
          e.preventDefault();
          approach?.(id);
          return;
        }
        node = node.parent;
      }
    }
    canvas.addEventListener('dblclick', visit);
    return () => canvas.removeEventListener('dblclick', visit);
  }, [approach, canvas, camera, scene]);
  function orbitSelection() {
    const c = controls.current,
      state = useStore.getState();
    if (
      !c ||
      orthographic ||
      canvas.dataset.dragging ||
      (c.currentAction !== CameraControlsImpl.ACTION.ROTATE &&
        c.currentAction !== CameraControlsImpl.ACTION.TOUCH_ROTATE)
    )
      return;
    const p = state.placements.find((p) => p.id === state.selectedPlacementId);
    const item = state.experience?.objects.find(
      (o) => o.id === state.selectedObjectId && !o.hidden,
    );
    if (p && state.walls[p.wallId]) {
      const lift = frameLifts(state.placements, state.walls, p.id).get(p.id);
      c.setOrbitPoint(
        ...placementTransform(p, state.walls[p.wallId], width, height, lift).position,
      );
    } else if (item) c.setOrbitPoint(item.x - width / 2, itemCenter(item), item.z - height / 2);
  }
  useEffect(() => {
    const c = controls.current!;
    const left = c.mouseButtons.left;
    function down(e: KeyboardEvent) {
      if (
        e.code !== 'Space' ||
        isTyping(e) ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof Element && e.target.closest('button,a,summary'))
      )
        return;
      e.preventDefault();
      c.mouseButtons.left = CameraControlsImpl.ACTION.TRUCK;
      canvas.dataset.pan = 'true';
    }
    function up(e: Event) {
      if (e instanceof KeyboardEvent && e.code !== 'Space') return;
      c.mouseButtons.left = left;
      delete canvas.dataset.pan;
    }
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', up);
    return () => {
      delete canvas.dataset.pan;
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', up);
    };
  }, [canvas, camera, controls]);
  useEffect(() => {
    if (orthographic !== (view !== 'Perspective') || !controls.current) return;
    const c = controls.current;
    const previous = previousView.current;
    // Keep a manually positioned camera when toolbars, fonts or sidebars resize
    // the canvas. Only re-fit an untouched view, never a live drag.
    if (
      previous &&
      previous.focus === focus &&
      previous.camera === camera &&
      previous.width === width &&
      previous.height === height &&
      (canvas.dataset.dragging ||
        c.getPosition(new Vector3()).distanceTo(previous.eye) > 0.001 ||
        Math.abs(camera.zoom - previous.zoom) > 0.001)
    )
      return;
    const animate =
      !!focus &&
      focus !== previous?.focus &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fitted = { focus, width, height, camera, eye: new Vector3(), zoom: camera.zoom };
    previousView.current = fitted;
    function remember() {
      c.getPosition(fitted.eye);
      fitted.zoom = camera.zoom;
    }
    void c.setFocalOffset(0, 0, 0, animate);
    if (focus?.shot) {
      const { eye, target, zoom } = focus.shot;
      void c.zoomTo(zoom, animate);
      void c.setLookAt(...eye, ...target, animate);
      remember();
      return;
    }
    if (orthographic) {
      const top = view === 'Top',
        side = view === 'Side',
        d = 1.5 * Math.max(width, height, 5);
      const zoom =
        0.84 * Math.min(size.width / (side ? height : width), size.height / (top ? height : 4));
      void c.zoomTo(zoom, animate);
      void c.setLookAt(
        side ? d : 0,
        top ? d : 1.5,
        top ? 0.001 : side ? 0 : d,
        0,
        top ? 0 : 1.5,
        0,
        animate,
      );
      remember();
      return;
    }
    const verticalFov = (42 * Math.PI) / 180;
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * (size.width / size.height));
    const state = useStore.getState();
    const p = state.placements.find((p) => p.id === focus?.id);
    const wall = p && state.walls[p.wallId];
    if (p && wall) {
      const {
        position: [x, y, z],
        rotation: [, yaw],
      } = placementTransform(
        p,
        wall,
        width,
        height,
        frameLifts(state.placements, state.walls, p.id).get(p.id),
      );
      const box = outerSize(p);
      const dist = Math.max(
        1.1,
        0.84 *
          Math.max(box.width / Math.tan(horizontalFov / 2), box.height / Math.tan(verticalFov / 2)),
      );
      void controls.current?.setLookAt(
        x + Math.sin(yaw) * dist,
        y,
        z + Math.cos(yaw) * dist,
        x,
        y,
        z,
        animate,
      );
      remember();
      return;
    }
    const item = state.experience?.objects.find(
      (o) => o.id === focus?.id && o.floor === state.activeFloor,
    );
    if (item) {
      const x = item.x - width / 2,
        z = item.z - height / 2;
      const y = itemCenter(item);
      const yaw = rotationOf(item) + (item.artworkId ? 0 : 0.55);
      const distance = Math.max(1.7, (item.scale ?? 1) * 2.1);
      void c.setLookAt(
        x + Math.sin(yaw) * distance,
        y + (item.artworkId ? 0.25 : 1.6),
        z + Math.cos(yaw) * distance,
        x,
        y,
        z,
        animate,
      );
      remember();
      return;
    }
    const radius = Math.hypot(width / 2, height / 2, 1.25);
    const distance = radius / Math.sin(Math.min(verticalFov, horizontalFov) / 2);
    const component = distance / Math.sqrt(3);
    void controls.current?.setLookAt(component, component + 1, component, 0, 1, 0, animate);
    remember();
  }, [width, height, size.width, size.height, focus, controls, orthographic, view, camera, canvas]);
  function updateWalls() {
    const { x, z } = camera.position;
    const mask = dollhouse
      ? (x > width / 2 ? 1 : x < -width / 2 ? 2 : 0) |
        (z > height / 2 ? 4 : z < -height / 2 ? 8 : 0)
      : 0;
    if (mask !== last.current) {
      last.current = mask;
      onCut(mask);
    }
  }
  useEffect(() => {
    updateWalls();
  });
  return (
    <CameraControls
      ref={controls}
      onChange={updateWalls}
      onStart={orbitSelection}
      smoothTime={0.14}
      draggingSmoothTime={0.075}
      dollySpeed={0.85}
      dollyToCursor
      makeDefault
      minDistance={0.45}
      maxDistance={150}
    />
  );
}

function Preview3d({
  dark = false,
  paused = false,
  arrange,
  focus,
  approach,
  controls,
  dollhouse,
}: CameraProps & {
  dark?: boolean;
  paused?: boolean;
  arrange?: ArrangeOptions;
}) {
  const [mask, setMask] = useState(0);
  const walls = useStore((s) => s.walls),
    width = useStore((s) => s.width),
    height = useStore((s) => s.height);
  const hidden = useMemo(
    () =>
      !dollhouse
        ? undefined
        : new Set(
            Object.values(walls)
              .filter(
                ({ line: { start: a, end: b } }) =>
                  (a.x === b.x && ((a.x === width && mask & 1) || (a.x === 0 && mask & 2))) ||
                  (a.y === b.y && ((a.y === height && mask & 4) || (a.y === 0 && mask & 8))),
              )
              .map((w) => w.id),
          ),
    [walls, dollhouse, mask, width, height],
  );

  const activeFloor = useStore((s) => s.activeFloor);
  const setup = useStore(gallerySetupFrom);
  const artworks = useStore((state) => state.artworks);
  const selectedWallIds = useStore((state) => state.selectedWallIds);
  const picked = useStore((s) => s.selectedObjectId);
  const selectedPlacementId = useStore((state) => state.selectedPlacementId);
  return (
    <Canvas
      shadows
      camera={{ fov: 42, position: [15, 16, 15], near: 0.1, far: 250 }}
      dpr={[1, 2]}
      frameloop={paused ? 'never' : 'always'}
    >
      {focus?.view && focus.view !== 'Perspective' && (
        <OrthographicCamera makeDefault position={[15, 16, 15]} near={0.01} far={250} zoom={35} />
      )}
      <GalleryScene
        darkStage={dark}
        hiddenWalls={hidden}
        hideRooflights={dollhouse || focus?.view === 'Top'}
        onlyFloor={activeFloor}
        editing={!!arrange}
        setup={setup}
        artworks={artworks}
        selectedWallIds={selectedWallIds}
        selectedObjectId={arrange ? picked : null}
        selectedPlacementId={selectedPlacementId}
        onArtworkClick={(id) => useStore.getState().selectPlacement(id)}
        onCurveClick={() => {
          const state = useStore.getState();
          if (state.activeArtworkId)
            state.setArtworkMessage('Choose a straight, solid wall to hang artwork.');
        }}
        onWallClick={(id, event) => {
          if (arrange) return;
          const state = useStore.getState();
          if (state.activeArtworkId && event.face) {
            const normal = event.face.normal.clone().transformDirection(event.object.matrixWorld);
            if (event.object.userData.glazing || !solidFace(state.walls[id], normal)) {
              state.setArtworkMessage('Choose a wall face to hang your artwork.');
              return;
            }
            state.placeArtwork(
              state.activeArtworkId,
              placementAtPoint(state.walls[id], event.point, normal, state.width, state.height),
            );
          } else if (event.ctrlKey || event.metaKey || event.shiftKey) state.toggleSelectedWall(id);
          else state.setSelectedWall(id);
        }}
      />
      <ArtworkDropTarget />
      {arrange && !paused && <Arrange {...arrange} />}
      <RoomCamera
        approach={approach}
        controls={controls}
        focus={focus}
        dollhouse={dollhouse}
        onCut={setMask}
      />
    </Canvas>
  );
}

const MemoizedPreview3d = memo(Preview3d);
export default MemoizedPreview3d;
