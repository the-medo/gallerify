import CameraControlsImpl from 'camera-controls';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Plane, Quaternion, Raycaster, Vector2, Vector3, type Object3D } from 'three';
import type { GallerySetup } from '../../../lib/gallery.ts';
import type { ArtworkPlacement } from '../../../lib/artwork.ts';
import type { Furnishing } from '../../../lib/experience.ts';
import { gallerySetupFrom, useStore } from '../../../store/store.ts';
import { copyForDrag, draggedAction } from '../../../utils/decorating.ts';
import { artworkDrag, atGrab, furnitureDrag } from '../../../utils/dragPlacement.ts';
import {
  solidFace,
  outerSize,
  placementAtPoint,
  placementTransform,
  wallBasis,
} from '../../../utils/artworkGeometry.ts';

export type ArrangeOptions = {
  snap: boolean;
  status: (message: string) => void;
};
type Change = Partial<GallerySetup>;
type Movement = {
  placement?: string;
  label: string;
  update: (snap: boolean, final: boolean) => 'defer' | void;
  animate?: (time: number) => void;
  finish: () => { change: Change; message: string } | string | undefined;
  restore: () => void;
};
type Gesture = Movement & {
  source: string;
  id: string;
  copying: boolean;
  resize: boolean;
  pointer: number;
  start: Vector2;
  moved: boolean;
  original: ReturnType<typeof useStore.getState>;
  release: () => void;
};

// The live scene is the preview. Only move the grabbed meshes while dragging,
// then commit once and let React rebuild labels, shadows and the inspector.
export default function Arrange({ snap, status }: ArrangeOptions) {
  const gl = useThree((s) => s.gl),
    camera = useThree((s) => s.camera),
    scene = useThree((s) => s.scene),
    get = useThree((s) => s.get);
  const frame = useRef<(delta: number) => void>();
  useFrame((_, delta) => frame.current?.(delta));
  useEffect(() => {
    const canvas = gl.domElement,
      raycaster = new Raycaster(),
      cursor = new Vector2();
    let drag: Gesture | undefined,
      pending: PointerEvent | undefined,
      lastEvent: PointerEvent | undefined;
    let edgeSince = 0;
    const ghosts: Object3D[] = [];
    function clone(node: Object3D) {
      const copy = node.clone(true);
      copy.traverse((child) => {
        if (child.type.endsWith('Light') || child.userData.resize) child.visible = false;
      });
      node.parent!.add(copy);
      ghosts.push(copy);
      return copy;
    }
    function clearCopies() {
      for (const node of ghosts) node.removeFromParent();
      ghosts.length = 0;
    }
    function aim(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      cursor.set(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      );
      raycaster.setFromCamera(cursor, camera);
    }
    function artMotion(
      node: Object3D,
      p: ArtworkPlacement,
      resize: boolean,
      setup: GallerySetup,
    ): Movement | undefined {
      const { walls, width, height } = useStore.getState();
      const wall = walls[p.wallId],
        t = wallBasis(wall);
      const center = node.position.clone(),
        rotation = node.quaternion.clone();
      const plane = new Plane().setFromNormalAndCoplanarPoint(new Vector3(-t.z, 0, t.x), center);
      const project = () => raycaster.ray.intersectPlane(plane, new Vector3());
      const first = project()?.sub(center);
      if (!first) return;
      const grab = { right: (first.x * t.x + first.z * t.z) * p.side, up: first.y };
      let plaque: Object3D | undefined;
      const targets: Object3D[] = [];
      scene.traverse((o) => {
        if (o.userData.plaque === p.id) plaque = o;
        if (o.userData.wallId || o.userData.curve) targets.push(o);
      });
      const editor = artworkDrag(setup, p, walls);
      const originalSize = outerSize(p);
      const fromPosition = center.clone(),
        fromRotation = rotation.clone();
      const goal = center.clone(),
        orientation = rotation.clone();
      const axis = new Vector3(0, 1, 0);
      let turnStart = -Infinity;
      let distant: { wall: string; since: number } | undefined;
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const lastCursor = cursor.clone();
      let previous = p,
        change: Change | undefined,
        overlap = false,
        notice = '';
      function animate(now: number) {
        if (turnStart === -Infinity) return;
        const u = Math.min(1, Math.max(0, (now - turnStart) / 105));
        const progress = 1 - (1 - u) ** 3;
        node.position.lerpVectors(fromPosition, goal, progress);
        node.quaternion.slerpQuaternions(fromRotation, orientation, progress);
        if (u === 1) turnStart = -Infinity;
      }
      function target(snap: boolean, final: boolean) {
        if (resize) {
          const here = project();
          if (!here) return 'Drag a corner along the wall.';
          const delta = here.sub(center).sub(first!);
          const ratio = p.height / p.width;
          const horizontal = Math.sign(grab.right) * p.side * (delta.x * t.x + delta.z * t.z);
          return editor.resize(
            p.width +
              (2 * (horizontal + Math.sign(grab.up) * delta.y * ratio)) / (1 + ratio * ratio),
            snap,
          );
        }
        // Ignore the picture, trim, furniture and labels. A window, end cap
        // or curved wall must not send a frame through to the room behind it.
        const hit = raycaster.intersectObjects(targets, false)[0];
        const w = hit && walls[hit.object.userData.wallId];
        if (distant?.wall !== w?.id) distant = undefined;
        if (!w || !hit.face || w.glass || hit.object.userData.glazing)
          return 'Move over a solid wall.';
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        const dir = wallBasis(w);
        if (!solidFace(w, n)) return 'Move over a wall face.';
        // Crossing an open doorway can expose the wall in the next room for
        // just one frame. Require a brief hover before previewing that jump.
        if (!final && w.id !== previous.wallId && Math.abs(n.dot(goal) - n.dot(hit.point)) > 1.5) {
          distant ??= { wall: w.id, since: performance.now() };
          if (performance.now() - distant.since < 70) return 'defer';
        }
        const hitAnchor = placementAtPoint(w, hit.point, n, width, height);
        const basis = wallBasis(walls[previous.wallId]);
        const turning = previous.side * hitAnchor.side * (dir.x * basis.x + dir.z * basis.z) < 0.99;
        // A few pixels of tolerance at a corner prevent flipping back and
        // forth. A deliberate drop always resolves the actual release point.
        if (turning && !final) {
          const dx = ((cursor.x - lastCursor.x) * canvas.clientWidth) / 2,
            dy = ((cursor.y - lastCursor.y) * canvas.clientHeight) / 2;
          if (Math.hypot(dx, dy) < 5) return;
        }
        // Intersect the front of the frame, not the wall behind it. Use the
        // same grab offset when the destination runs in the opposite direction.
        const pos = placementTransform({ ...p, ...hitAnchor }, w, width, height).position;
        const face = new Plane().setFromNormalAndCoplanarPoint(n, new Vector3(...pos));
        const point = raycaster.ray.intersectPlane(face, new Vector3());
        if (!point) return 'Move over a wall face.';
        let dest = atGrab(p, placementAtPoint(w, point, n, width, height), grab);
        // A deep frame beneath this one changes the pointer's intersection
        // noticeably when looking across a wall at a shallow angle.
        const lift = editor.lift(dest);
        if (lift) {
          face.constant -= lift;
          const raised = raycaster.ray.intersectPlane(face, point);
          if (raised) dest = atGrab(p, placementAtPoint(w, raised, n, width, height), grab);
        }
        return editor.move(dest, snap);
      }
      return {
        label: resize ? 'Resize artwork' : 'Move artwork',
        placement: p.id,
        animate,
        update(snap, final) {
          const result = target(snap, final);
          if (!result) return;
          if (result === 'defer') return 'defer' as const;
          if (typeof result === 'string') {
            notice = result;
            status(change ? 'Keeping the last supported position. ' + result : result);
            return;
          }
          notice = '';
          if (plaque) plaque.visible = false;
          const { piece, lift } = result;
          change = result.change;
          overlap = lift > 0;
          const pose = placementTransform(piece, walls[piece.wallId], width, height, lift);
          const nextRotation = new Quaternion().setFromAxisAngle(axis, pose.rotation[1]);
          const next = new Vector3(...pose.position);
          if (
            smooth &&
            !final &&
            orientation.angleTo(nextRotation) > 0.1 &&
            goal.distanceTo(next) < Math.max(2, p.width * 2)
          ) {
            turnStart = performance.now();
            fromPosition.copy(node.position);
            fromRotation.copy(node.quaternion);
          }
          orientation.copy(nextRotation);
          goal.copy(next);
          if (final || turnStart === -Infinity) {
            node.position.copy(goal);
            node.quaternion.copy(orientation);
          }
          if (resize) {
            const size = outerSize(piece);
            node.scale.set(size.width / originalSize.width, size.height / originalSize.height, 1);
          }
          lastCursor.copy(cursor);
          previous = piece;
          status(
            (overlap ? 'Overlapping artwork · ' : '') +
              piece.width.toFixed(2) +
              ' × ' +
              piece.height.toFixed(2) +
              ' m · center ' +
              piece.elevation.toFixed(2) +
              ' m',
          );
        },
        finish() {
          if (plaque) plaque.visible = true;
          if (!change) return notice || undefined;
          node.position.copy(goal);
          node.quaternion.copy(orientation);
          return {
            change,
            message: notice
              ? 'Placed at the last supported position.'
              : overlap
              ? 'Placed on top of another artwork.'
              : resize
              ? 'Artwork resized.'
              : 'Artwork moved.',
          };
        },
        restore() {
          if (plaque) plaque.visible = true;
          node.position.copy(center);
          node.quaternion.copy(rotation);
          node.scale.set(1, 1, 1);
        },
      };
    }
    function itemMotion(
      item: Furnishing,
      y: number,
      setup: GallerySetup,
      before: GallerySetup,
      sources?: Map<string, string>,
    ): Movement | undefined {
      const state = useStore.getState();
      const editor = furnitureDrag(setup, item, state.walls, before);
      if (editor.members.some((o) => o.locked)) {
        status('Unlock the object or its group in Layers to move it.');
        return;
      }
      const plane = new Plane(new Vector3(0, 1, 0), -y);
      const project = () => raycaster.ray.intersectPlane(plane, new Vector3());
      const origin = project();
      if (!origin) {
        status('Use Top or Perspective to move furniture.');
        return;
      }
      const nodes: { node: Object3D; start: Vector3 }[] = [];
      const ids = new Set(editor.members.map((m) => sources?.get(m.id) ?? m.id));
      scene.traverse((node) => {
        if (ids.has(node.userData.furnishing)) nodes.push({ node, start: node.position.clone() });
      });
      if (sources) for (const entry of nodes) entry.node = clone(entry.node);
      const history: Furnishing[] = [];
      let target: Furnishing | undefined,
        adjusted = false;
      function display(p: Furnishing) {
        for (const { node, start } of nodes)
          node.position.set(start.x + p.x - item.x, start.y, start.z + p.z - item.z);
      }
      return {
        label: 'Move ' + (item.name ?? item.kind),
        update(snap) {
          const delta = project()?.sub(origin!);
          if (!delta) return;
          const x = item.x + delta.x,
            z = item.z + delta.z;
          const next = editor.move(x, z, snap);
          const sample = history[history.length - 1];
          if (target && (!sample || Math.hypot(target.x - sample.x, target.z - sample.z) > 0.12)) {
            history.push(target);
            if (history.length > 8) history.shift();
          }
          adjusted = Math.hypot(x - next.x, z - next.z) > 0.085;
          target = next;
          display(target);
          status(
            (adjusted ? 'Keeping clearance · ' : '') +
              'X ' +
              next.x.toFixed(2) +
              ' m · Z ' +
              next.z.toFixed(2) +
              ' m',
          );
        },
        finish() {
          if (!target) return;
          const result = editor.finish(target, history);
          if (typeof result === 'string') return result;
          display(result.piece);
          return {
            change: result.change,
            message: result.reason
              ? 'Kept a nearby accessible spot. ' + result.reason
              : adjusted
              ? 'Placed with clearance.'
              : 'Position applied.',
          };
        },
        restore() {
          display(item);
        },
      };
    }
    function down(e: PointerEvent) {
      if (drag) {
        e.stopImmediatePropagation();
        return;
      }
      if (canvas.dataset.pan || e.button !== 0 || !e.isPrimary) return;
      aim(e);
      const hit = raycaster.intersectObjects(scene.children, true)[0];
      let node: Object3D | null = hit?.object;
      while (node && !node.userData.placement && !node.userData.furnishing) node = node.parent;
      if (!node) return;
      const state = useStore.getState(),
        before = gallerySetupFrom(state);
      const source: string = node.userData.placement ?? node.userData.furnishing;
      const resize = !!hit.object.userData.resize;
      const copying = e.altKey && !resize;
      const copy = copying ? copyForDrag(before, source) : undefined;
      if (typeof copy === 'string') {
        e.stopImmediatePropagation();
        status(copy);
        return;
      }
      const setup = copy?.setup ?? before,
        id = copy?.id ?? source;
      const p = setup.placements.find((p) => p.id === id);
      const item = setup.experience?.objects.find((o) => o.id === id);
      const motion = p
        ? artMotion(copy ? clone(node) : node, p, resize, setup)
        : item
        ? itemMotion(item, hit.point.y, setup, before, copy?.sources)
        : undefined;
      if (!motion) {
        clearCopies();
        return;
      }
      e.stopImmediatePropagation();
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const active = get().controls;
      const controls = active instanceof CameraControlsImpl ? active : null;
      const enabled = controls?.enabled;
      if (controls) {
        // Freeze any remaining camera momentum at the point we actually hit.
        if (controls.active) {
          const eye = controls.getPosition(new Vector3(), false),
            target = controls.getTarget(new Vector3(), false);
          void controls.setLookAt(eye.x, eye.y, eye.z, target.x, target.y, target.z, false);
          void controls.zoomTo(camera.zoom, false);
        }
        controls.enabled = false;
      }
      canvas.dataset.dragging = 'true';
      canvas.style.cursor = 'grabbing';
      drag = {
        ...motion,
        source,
        id,
        copying,
        resize,
        pointer: e.pointerId,
        start: new Vector2(e.clientX, e.clientY),
        original: state,
        moved: false,
        release() {
          clearCopies();
          if (controls && enabled !== undefined) controls.enabled = enabled;
          if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
          delete canvas.dataset.dragging;
          canvas.style.cursor = '';
        },
      };
    }
    function flush(e: PointerEvent, final: boolean) {
      if (!drag) return;
      if (!drag.moved && Math.hypot(drag.start.x - e.clientX, drag.start.y - e.clientY) < 3) return;
      drag.moved = true;
      lastEvent = e;
      aim(e);
      if (drag.update(snap && !e.altKey && !e.shiftKey, final) === 'defer') pending = e;
    }
    function move(e: PointerEvent) {
      if (!drag || drag.pointer !== e.pointerId) return;
      e.stopImmediatePropagation();
      pending = e;
    }
    function edgePan(delta: number) {
      if (!lastEvent || !drag?.moved || drag.resize) return;
      const controls = get().controls;
      if (!(controls instanceof CameraControlsImpl)) return;
      const rect = canvas.getBoundingClientRect();
      const x = lastEvent.clientX - rect.left,
        y = lastEvent.clientY - rect.top;
      const rate = (p: number, length: number) => {
        const band = Math.min(46, length * 0.12);
        const strength = Math.max(0, 1 - Math.min(p, length - p) / band);
        return (p < length / 2 ? -1 : 1) * strength * strength;
      };
      const dx = rate(x, rect.width),
        dy = rate(y, rect.height);
      if (x < 0 || y < 0 || x > rect.width || y > rect.height || (!dx && !dy)) {
        edgeSince = 0;
        return;
      }
      if (!edgeSince) edgeSince = performance.now();
      if (performance.now() - edgeSince < 160) return;
      const span =
        'isOrthographicCamera' in camera ? rect.height / camera.zoom : controls.distance * 0.77;
      const speed = Math.min(delta, 0.04) * Math.min(4, span * 0.7);
      void controls.truck(dx * speed, dy * speed, false);
      controls.update(0);
      camera.updateMatrixWorld();
      flush(lastEvent, false);
    }
    frame.current = (delta) => {
      if (pending) {
        const event = pending;
        pending = undefined;
        flush(event, false);
      }
      edgePan(delta);
      drag?.animate?.(performance.now());
    };
    function clear(restore = true) {
      const current = drag;
      drag = undefined;
      pending = lastEvent = undefined;
      edgeSince = 0;
      if (!current) return;
      if (restore) current.restore();
      current.release();
    }
    function up(e: PointerEvent) {
      if (!drag || drag.pointer !== e.pointerId) return;
      e.stopImmediatePropagation();
      const { original, label, placement, source, id, copying } = drag;
      const state = useStore.getState();
      if (
        original.placements !== state.placements ||
        original.experience !== state.experience ||
        original.walls !== state.walls ||
        original.tour !== state.tour
      ) {
        clear();
        status('The gallery changed. Drag again.');
        return;
      }
      if (pending) flush(pending, false);
      flush(e, true);
      const result = drag.finish();
      if (typeof result === 'string') {
        clear();
        status(result);
        return;
      }
      clear(!result);
      if (result) {
        const action = draggedAction(
          gallerySetupFrom(original),
          result.change,
          state.walls,
          source,
          id,
        );
        state.edit(
          copying ? (placement ? 'Duplicate artwork' : 'Duplicate furniture') : label,
          result.change,
          action,
        );
      }
      const selected = result ? id : source;
      if (placement) state.selectPlacement(selected);
      else state.selectObject(selected);
      status(
        copying && result
          ? 'Copy placed. Shift+R repeats the spacing.'
          : result?.message ??
              (placement ? 'Drag a corner to resize.' : 'Drag furniture along the floor.'),
      );
    }
    function cancel(e: Event) {
      if (!drag || (e instanceof PointerEvent && e.pointerId !== drag.pointer)) return;
      clear();
      status('Edit cancelled.');
    }
    function key(e: KeyboardEvent) {
      if (!drag) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancel(e);
      }
      if (
        ((e.ctrlKey || e.metaKey) && ['k', 'y', 'z'].includes(e.key.toLowerCase())) ||
        ['Delete', '?', 'R'].includes(e.key)
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }
    canvas.addEventListener('pointerdown', down, true);
    canvas.addEventListener('pointermove', move, true);
    canvas.addEventListener('pointerup', up, true);
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('lostpointercapture', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', key, true);
    return () => {
      frame.current = undefined;
      clear();
      canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('pointermove', move, true);
      canvas.removeEventListener('pointerup', up, true);
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('lostpointercapture', cancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', key, true);
    };
  }, [gl, camera, scene, get, snap, status]);
  return null;
}
