import { Glow } from './glow.ts';
import { useContext } from 'react';
import type { ThreeElements } from '@react-three/fiber';
import { RoomLighting } from './roomLighting.ts';

export default function SurfaceMaterial(props: ThreeElements['meshStandardMaterial']) {
  const glow = useContext(Glow);
  const field = useContext(RoomLighting);
  return (
    <meshStandardMaterial
      key={field?.map.uuid}
      {...(glow
        ? { emissive: props.color ?? 'white', emissiveIntensity: glow }
        : { emissive: 'black', emissiveIntensity: 0 })}
      {...props}
      {...(field ? { onBeforeCompile: field.apply } : {})}
    />
  );
}
