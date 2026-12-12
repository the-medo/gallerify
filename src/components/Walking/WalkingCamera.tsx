import { PerspectiveCamera } from 'three';
import type { Viewpoint } from '../../lib/studio.ts';
import type { navigation } from '../../utils/navigation.ts';
import { tourLeg } from '../../utils/tour.ts';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ExhibitionScene } from '../../lib/publication.ts';
import { EYE_HEIGHT, WALK_SPEED } from '../../utils/walking.ts';

export type WalkDirection = 'forward' | 'backward' | 'left' | 'right';
export type WalkInput = MutableRefObject<Set<WalkDirection>>;

const movementKeys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyQ',
  'KeyE',
]);

export default function WalkingCamera({
  nav,
  startAt,
  pose,
  onFloor,
  tourView,
  reduced,
  onManual,
  onArrive,
  input,
  restart,
  onReady,
  enabled = true,
}: {
  setup: ExhibitionScene;
  onFloor: (index: number) => void;
  startAt?: Viewpoint | null;
  pose: MutableRefObject<Viewpoint>;
  nav: ReturnType<typeof navigation>;
  tourView: Viewpoint | null;
  reduced: boolean;
  onManual: () => void;
  onArrive: () => void;
  input: WalkInput;
  restart: number;
  onReady: () => void;
  enabled?: boolean;
}) {
  const camera = useThree((state) => state.camera);
  const aspect = useThree((state) => state.size.width / state.size.height);
  useLayoutEffect(() => {
    // Keep at least a 56° horizontal field of view on portrait screens.
    if (camera instanceof PerspectiveCamera && aspect > 0) {
      const vertical = 2 * Math.atan(Math.tan((28 * Math.PI) / 180) / aspect);
      camera.fov = Math.max(70, Math.min(110, (vertical * 180) / Math.PI));
      camera.updateProjectionMatrix();
    }
  }, [aspect, camera]);
  const canvas = useThree((state) => state.gl.domElement);
  const entrance = !restart && startAt ? startAt : nav.entrance;
  const motion = useRef<{ leg: ReturnType<typeof tourLeg>; elapsed: number; done: boolean } | null>(
    null,
  );
  const lastFloor = useRef(-1);
  const keys = useRef(new Set<string>());
  const look = useRef({ yaw: 0, pitch: 0 });

  useLayoutEffect(() => {
    const initial =
      !restart && startAt ? startAt : { ...entrance, y: EYE_HEIGHT, pitch: 0, yaw: 0 };
    camera.position.set(initial.x, initial.y, initial.z);
    camera.rotation.set(initial.pitch, initial.yaw, 0, 'YXZ');
    look.current = { yaw: initial.yaw, pitch: initial.pitch };
    pose.current = { ...initial };
    keys.current.clear();
    input.current.clear();
    onReady();
  }, [camera, entrance, restart, input, onReady, startAt, pose]);

  useEffect(() => {
    motion.current = null;
    if (!tourView) return;
    const start = {
      x: camera.position.x,
      z: camera.position.z,
      y: camera.position.y,
      ...look.current,
    };
    const route = nav.path(start, tourView);
    if (!route) {
      onManual();
      return;
    }
    motion.current = { leg: tourLeg(start, tourView, route), elapsed: 0, done: false };
  }, [nav, tourView, camera, onManual]);
  useEffect(() => {
    if (!enabled) {
      keys.current.clear();
      input.current.clear();
      return;
    }
    let drag: { id: number; x: number; y: number } | null = null;
    const clearInput = () => {
      keys.current.clear();
      input.current.clear();
      drag = null;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('select, input, textarea'))
        return;
      if (!movementKeys.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
      onManual();
      event.preventDefault();
      keys.current.add(event.code);
    };
    const onKeyUp = (event: KeyboardEvent) => keys.current.delete(event.code);
    const turn = (dx: number, dy: number) => {
      onManual();
      look.current.yaw -= dx * 0.0025;
      look.current.pitch = Math.max(-1.3, Math.min(1.3, look.current.pitch - dy * 0.0025));
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || document.pointerLockElement === canvas || drag) return;
      canvas.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      turn(event.clientX - drag.x, event.clientY - drag.y);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const onPointerUp = (event: PointerEvent) => {
      if (drag?.id === event.pointerId) drag = null;
    };
    const onMouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement === canvas) turn(event.movementX, event.movementY);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInput);
    document.addEventListener('visibilitychange', clearInput);
    document.addEventListener('pointerlockchange', clearInput);
    document.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('lostpointercapture', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    return () => {
      clearInput();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInput);
      document.removeEventListener('visibilitychange', clearInput);
      document.removeEventListener('pointerlockchange', clearInput);
      document.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('lostpointercapture', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    };
  }, [canvas, input, enabled, onManual]);

  useFrame((_, delta) => {
    if (!enabled) return;
    pose.current.x = camera.position.x;
    pose.current.y = camera.position.y;
    pose.current.z = camera.position.z;
    pose.current.yaw = look.current.yaw;
    pose.current.pitch = look.current.pitch;
    const floor = nav.levelAt(camera.position);
    if (lastFloor.current !== floor) {
      lastFloor.current = floor;
      onFloor(floor);
    }
    const elapsed = Math.min(delta, 0.05);
    if (tourView && input.current.size) {
      onManual();
      return;
    }
    const active = motion.current;
    if (tourView && active) {
      if (active.done) return;
      active.elapsed = reduced ? active.leg.duration : active.elapsed + elapsed;
      const p = active.leg.sample(active.elapsed);
      camera.position.set(p.x, p.y, p.z);
      camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
      look.current = { yaw: p.yaw, pitch: p.pitch };
      if (active.elapsed >= active.leg.duration) {
        active.done = true;
        onArrive();
      }
      return;
    }
    const pressed = (...codes: string[]) => codes.some((code) => keys.current.has(code));
    const forward =
      Number(pressed('KeyW', 'ArrowUp') || input.current.has('forward')) -
      Number(pressed('KeyS', 'ArrowDown') || input.current.has('backward'));
    const right =
      Number(pressed('KeyD', 'ArrowRight') || input.current.has('right')) -
      Number(pressed('KeyA', 'ArrowLeft') || input.current.has('left'));
    look.current.yaw += (Number(pressed('KeyQ')) - Number(pressed('KeyE'))) * elapsed * 1.6;
    const { yaw, pitch } = look.current;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    if (!forward && !right) return;
    const distance = (WALK_SPEED * elapsed) / Math.hypot(forward, right);
    const next = nav.move(camera.position, {
      x: (right * Math.cos(yaw) - forward * Math.sin(yaw)) * distance,
      z: (-forward * Math.cos(yaw) - right * Math.sin(yaw)) * distance,
    });
    camera.position.set(next.x, next.y, next.z);
  });

  return null;
}
