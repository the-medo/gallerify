import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  Box3,
  type Color,
  Group,
  LoadingManager,
  Mesh,
  MeshStandardMaterial,
  Texture,
  Vector3,
} from 'three';
import { modelUrl } from '../../../lib/model-library.ts';
import type { Furnishing } from '../../../lib/experience.ts';
import type { DisplayMedia } from './DisplayPiece.tsx';

async function load(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Model unavailable');
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const manager = new LoadingManager();
  manager.setURLModifier((uri) => {
    if (!uri.startsWith('data:') && !uri.startsWith('blob:'))
      throw new Error('Use embedded model resources');
    return uri;
  });
  const { scene } = await new GLTFLoader(manager).parseAsync(await response.arrayBuffer(), '');
  let count = 0;
  scene.traverse((o) => {
    if (o instanceof Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      count++;
    }
  });
  const box = new Box3().setFromObject(scene, true),
    size = box.getSize(new Vector3()),
    span = Math.max(...size.toArray());
  if (!count || !isFinite(span) || span <= 0) throw new Error('This model has no visible geometry');
  const center = box.getCenter(new Vector3());
  const normalized = new Group();
  const offset = new Group();
  offset.add(scene);
  offset.position.set(-center.x, -box.min.y, -center.z);
  normalized.add(offset);
  normalized.scale.setScalar(1 / span);
  return normalized;
}
function dispose(root: Group) {
  const textures = new Set<Texture>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    for (const material of [o.material].flat()) {
      for (const entry of Object.values(material))
        if (entry instanceof Texture) textures.add(entry);
      material.dispose();
    }
  });
  for (const texture of textures) {
    texture.dispose();
    texture.image?.close?.();
  }
}
const sources = new Map<string, { refs: number; data: Promise<Group> }>();
function acquire(url: string) {
  const source = sources.get(url) ?? { refs: 0, data: load(url) };
  if (!source.refs) {
    sources.set(url, source);
    // Let another canvas retry a transient failure while the old one is mounted.
    void source.data.catch(() => {
      if (sources.get(url) === source) sources.delete(url);
    });
  }
  source.refs++;
  return {
    data: source.data,
    release: () => {
      if (!--source.refs) {
        if (sources.get(url) === source) sources.delete(url);
        void source.data.then(dispose, () => {});
      }
    },
  };
}
function Instance({ asset, glow = 0 }: { asset: Group; glow?: number }) {
  const shadows = useThree((state) => state.gl.shadowMap);
  useLayoutEffect(() => {
    shadows.needsUpdate = true;
    return () => {
      shadows.needsUpdate = true;
    };
  }, [shadows, asset]);
  const { root, materials } = useMemo(() => {
    const root = asset.clone(true),
      materials: { local: MeshStandardMaterial; color: Color; intensity: number }[] = [];
    root.traverse((o) => {
      if (o instanceof Mesh) {
        const clone = (m: MeshStandardMaterial) => {
          const local = m.clone();
          materials.push({
            local,
            color: local.emissive?.clone(),
            intensity: local.emissiveIntensity,
          });
          return local;
        };
        o.material = Array.isArray(o.material) ? o.material.map(clone) : clone(o.material);
      }
    });
    return { root, materials };
  }, [asset]);
  useEffect(() => () => materials.forEach(({ local }) => local.dispose()), [materials]);
  useEffect(() => {
    for (const { local, color, intensity } of materials) {
      if (!local.emissive) continue;
      local.emissive.copy(glow ? local.color : color);
      local.emissiveIntensity = glow || intensity;
    }
  }, [glow, materials]);
  return <primitive object={root} dispose={null} />;
}
export default function ImportedModel({
  item,
  slug,
  onMedia,
}: { item: Furnishing } & DisplayMedia) {
  const [asset, set] = useState<Group | null>(),
    url = modelUrl(item.modelId!, slug);
  useEffect(() => {
    let active = true;
    const source = acquire(url);
    set(undefined);
    onMedia?.(item.id, false);
    source.data.then(
      (model) => {
        if (active) {
          set(model);
          onMedia?.(item.id, true);
        }
      },
      () => {
        if (active) {
          set(null);
          onMedia?.(item.id, false, true);
        }
      },
    );
    return () => {
      active = false;
      source.release();
    };
  }, [url, item.id, onMedia]);
  const mounted = item.kind !== 'custom';
  return (
    <group
      position-y={item.kind === 'pedestal' ? 0.975 : item.kind === 'vitrine' ? 0.816 : 0}
      scale={mounted ? 0.52 : 1}
      userData={{ modelId: item.modelId }}
    >
      {asset ? (
        <Instance asset={asset} glow={item.glow} />
      ) : (
        <mesh position-y={0.5}>
          <boxGeometry />
          <meshBasicMaterial wireframe color={asset === null ? '#c94927' : '#978b79'} />
        </mesh>
      )}
    </group>
  );
}
