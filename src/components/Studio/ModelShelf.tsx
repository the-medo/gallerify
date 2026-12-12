import { Canvas, useThree } from '@react-three/fiber';
import { useCallback, useLayoutEffect, useState } from 'react';
import {
  defaultLamp,
  isLamp,
  overhead,
  type Furnishing,
  type ObjectKind,
} from '../../lib/experience.ts';
import { models } from '../../lib/models.ts';
import { modelHeight } from '../../utils/furnishing.ts';
import { Piece } from '../Canvas/3D/Interior.tsx';
import ModelIcon from './ModelIcon.tsx';

const photos = new Map<string, string>();
type Entry = { kind: ObjectKind; name: string; modelId?: string };
const keyOf = (e: Entry) => e.modelId ?? e.kind;
export const modelDrag = 'application/x-gallerify-model';

// Photograph the actual meshes sequentially with one WebGL context, including owned GLBs.
function Photograph({ entry, save }: { entry: Entry; save: (id: string, url: string) => void }) {
  const { scene, camera, gl } = useThree();
  const { kind, modelId } = entry;
  const [loaded, setLoaded] = useState(!modelId);
  const onMedia = useCallback(
    (id: string, ready: boolean, failed?: boolean) => {
      if (failed) save(id, '');
      else setLoaded(ready);
    },
    [save],
  );
  const item: Furnishing = {
    x: 0,
    z: 0,
    floor: 0,
    id: keyOf(entry),
    kind,
    modelId,
    rotated: false,
    lamp: isLamp(kind) ? defaultLamp(kind) : undefined,
  };
  const h = Math.min(modelHeight(item), 2.6),
    [w, d] = models[kind].size;
  const scale = 1 / Math.max(h, w * 0.8, d, 0.45);
  const up = overhead(kind);
  useLayoutEffect(() => {
    if (!loaded) return;
    const frame = requestAnimationFrame(() => {
      camera.position.set(1.34, up ? -1.07 : 1.04, 2.4);
      camera.lookAt(0, 0, 0);
      gl.render(scene, camera);
      save(keyOf(entry), gl.domElement.toDataURL('image/png'));
    });
    return () => cancelAnimationFrame(frame);
  }, [entry, save, loaded, up, scene, camera, gl]);
  return (
    <>
      <hemisphereLight args={['#fff8ed', '#ccb698', 1.9]} />
      <directionalLight position={[4, 6, 3]} intensity={2.2} />
      <group scale={scale} position-y={((up ? 1 : -1) * h * scale) / 2}>
        <Piece item={item} height={up ? 0 : h} onMedia={onMedia} />
      </group>
    </>
  );
}
export default function ModelShelf({
  entries,
  choose,
  selected,
}: {
  entries: Entry[];
  choose: (e: Entry) => void;
  selected?: string;
}) {
  const [, refresh] = useState(0);
  const save = useCallback((id: string, url: string) => {
    photos.set(id, url);
    refresh((n) => n + 1);
  }, []);
  const pending = entries.find((e) => !photos.has(keyOf(e)));
  return (
    <>
      <div className={'model-shelf' + (entries[0] && isLamp(entries[0].kind) ? ' lamp-shelf' : '')}>
        {entries.map((e) => (
          <button
            type="button"
            key={keyOf(e)}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'copy';
              event.dataTransfer.setData(modelDrag, keyOf(e));
            }}
            aria-pressed={selected === keyOf(e)}
            onClick={() => choose(e)}
          >
            {photos.get(keyOf(e)) ? (
              <img draggable={false} src={photos.get(keyOf(e))} alt="" />
            ) : (
              <ModelIcon kind={e.kind} />
            )}
            {e.name}
          </button>
        ))}
      </div>
      {pending && (
        <div className="thumb-camera" aria-hidden="true">
          <Canvas dpr={1} frameloop="demand" camera={{ fov: 28 }}>
            <Photograph key={keyOf(pending)} entry={pending} save={save} />
          </Canvas>
        </div>
      )}
    </>
  );
}
