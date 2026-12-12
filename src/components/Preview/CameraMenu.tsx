import { useRef, type RefObject } from 'react';
import { Vector3 } from 'three';
import type CameraControlsImpl from 'camera-controls';
import { usePreference } from '../Studio/preferences.ts';
import './camera.css';
type Axis = 'Perspective' | 'Top' | 'Front' | 'Side';
type Shot = {
  view: Axis;
  eye: [number, number, number];
  target: [number, number, number];
  zoom: number;
};
export type Focus = { id: string; view?: Axis; shot?: Shot };

function validShots(shots: Shot[]) {
  return (
    Array.isArray(shots) &&
    shots.length <= 6 &&
    shots.every(
      (s) =>
        s &&
        ['Top', 'Side', 'Front', 'Perspective'].includes(s.view) &&
        [s.eye, s.target].every(
          (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite),
        ) &&
        Number.isFinite(s.zoom) &&
        s.zoom > 0,
    )
  );
}
export default function CameraMenu({
  storageKey,
  controls,
  focus,
  go,
  auto,
  toggle,
}: {
  storageKey: string;
  controls: RefObject<CameraControlsImpl>;
  focus?: Focus;
  go: (target: Focus) => void;
  auto: boolean;
  toggle: (next: boolean) => void;
}) {
  const [shots, save] = usePreference<Shot[]>(storageKey, [], validShots);
  const menu = useRef<HTMLDetailsElement>(null);
  const view = focus?.view ?? 'Perspective';
  function visit(view: Axis, shot?: Shot) {
    go({ id: '', view, shot });
    menu.current!.open = false;
  }
  function capture() {
    const c = controls.current;
    if (!c || shots.length >= 6) return;
    const eye = c.getPosition(new Vector3(), false).toArray(),
      target = c.getTarget(new Vector3(), false).toArray();
    save([...shots, { view, eye, target, zoom: c.camera.zoom }]);
  }
  return (
    <details
      className="camera-menu"
      ref={menu}
      onKeyDown={(e) => {
        if (e.key === 'Escape') menu.current!.open = false;
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
    >
      <summary title="Switch views and remember camera positions">Camera</summary>
      <div className="camera-options">
        <div className="view-cube" role="group" aria-label="View cube">
          {(['Top', 'Front', 'Side', 'Perspective'] as const).map((v) => (
            <button
              key={v}
              title={v === 'Perspective' ? 'Return to perspective' : v + ' orthographic view'}
              aria-pressed={view === v}
              onClick={() => visit(v)}
            >
              {v}
            </button>
          ))}
        </div>
        <label>
          <input type="checkbox" checked={auto} onChange={(e) => toggle(e.target.checked)} />
          Focus new pieces
        </label>
        <button
          disabled={shots.length === 6}
          title="Keep up to six views per floor on this device"
          onClick={capture}
        >
          Save camera position
        </button>
        {shots.map((s, i) => (
          <div className="camera-row" key={i}>
            <button onClick={() => visit(s.view, s)}>
              {s.view} {i + 1}
            </button>
            <button
              title="Remove view"
              aria-label={'Remove view ' + (i + 1)}
              onClick={() => save(shots.filter((a) => a !== s))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </details>
  );
}
