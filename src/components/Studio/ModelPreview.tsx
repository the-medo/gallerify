import { Suspense, useState } from 'react';
import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { overhead, type Furnishing } from '../../lib/experience.ts';
import { models } from '../../lib/models.ts';
import type { GallerySetup } from '../../lib/gallery.ts';
import { modelHeight, rotationOf } from '../../utils/furnishing.ts';
import { useStore } from '../../store/store.ts';
import GalleryScene from '../Canvas/3D/GalleryScene.tsx';
import { Piece } from '../Canvas/3D/Interior.tsx';

function Stage({ item }: { item: Furnishing }) {
  const artworks = useStore((s) => s.artworks);
  const hanging = overhead(item.kind),
    [w, d] = models[item.kind].size;
  const height = Math.min(2.6, modelHeight(item)) + (item.lamp?.drop ?? 0);
  const scale = item.scale ?? 1;
  const extent = Math.max(height, w * 0.94, d, 0.6);
  const dark = !!item.lamp;
  const angle = hanging ? -0.6 : 0.37;
  return (
    <>
      <color attach="background" args={[dark ? '#292930' : '#dfd5c1']} />
      <hemisphereLight args={[dark ? '#d1dfff' : '#fff7ec', '#c2ad92', dark ? 1.36 : 1.75]} />
      <directionalLight
        position={[3, hanging ? -5 : 6, 4]}
        intensity={dark ? 2.3 : 2.14}
        castShadow
        shadow-normalBias={0.012}
        shadow-camera-left={-2}
        shadow-camera-right={2}
        shadow-camera-bottom={-2}
        shadow-camera-top={2}
      />
      {dark && (
        <directionalLight position={[-3, hanging ? -2 : 2, 1]} color="#fff4e8" intensity={1.45} />
      )}
      <group scale={1 / (extent * scale)} position-y={((hanging ? 1 : -1) * height) / (2 * extent)}>
        <group scale={scale} rotation-y={rotationOf(item)}>
          <Piece artworks={artworks} item={item} height={hanging ? 0 : height} />
        </group>
        <mesh receiveShadow rotation-x={hanging ? Math.PI / 2 : -Math.PI / 2}>
          <planeGeometry args={[80, 80]} />
          <meshStandardMaterial color={dark ? '#9996a3' : '#e6d9c5'} />
        </mesh>
        <mesh receiveShadow position={[0, 0, -0.96 * extent * scale]}>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial color={dark ? '#898491' : '#ebdece'} />
        </mesh>
      </group>
      <OrbitControls
        key={String(hanging)}
        makeDefault
        enablePan={false}
        minDistance={0.92}
        maxDistance={4}
        minAzimuthAngle={-1.42}
        maxAzimuthAngle={1.42}
        minPolarAngle={hanging ? Math.PI / 2 + 0.03 : 0.2}
        maxPolarAngle={hanging ? Math.PI - 0.2 : Math.PI / 2 - 0.03}
        onUpdate={(c) => {
          c.setPolarAngle(Math.PI / 2 - angle);
        }}
      />
    </>
  );
}

export default function ModelPreview({ item, setup }: { item: Furnishing; setup: GallerySetup }) {
  const [gallery, show] = useState(false);
  const artworks = useStore((s) => s.artworks);
  const x = item.x - setup.dimensions.width / 2,
    z = item.z - setup.dimensions.height / 2;
  if (item.kind === 'custom' && !item.modelId)
    return (
      <div className="model-preview model-empty">
        <span>My models</span>
        <small>
          Import a sculpture or piece of furniture to preview it here. Your library is shared across
          galleries in this account.
        </small>
      </div>
    );
  return (
    <div className="model-preview">
      <Canvas
        key={gallery ? 'gallery' : 'model'}
        shadows
        dpr={[1, 1.5]}
        frameloop="demand"
        camera={
          gallery
            ? { position: [x + 1.65, 4.6, z + 2.42], fov: 49 }
            : { position: [0.955, overhead(item.kind) ? -0.78 : 0.78, 1.91], fov: 36 }
        }
      >
        {gallery ? (
          <>
            <Suspense fallback={null}>
              <GalleryScene onlyFloor={item.floor} setup={setup} artworks={artworks} />
            </Suspense>
            <OrbitControls target={[x, 1, z]} minDistance={0.5} maxPolarAngle={Math.PI / 2} />
          </>
        ) : (
          <Stage item={item} />
        )}
      </Canvas>
      <button onClick={() => show(!gallery)}>{gallery ? 'Model preview' : 'In gallery'}</button>
    </div>
  );
}
