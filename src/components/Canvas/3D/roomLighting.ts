import { createContext, useEffect, useMemo } from 'react';
import { DataTexture, LinearFilter, Vector2, type Shader } from 'three';
import type { RoomLight } from '../../../lib/studio.ts';
import { floorRooms, inRoom, type FloorPlan } from '../../../utils/floors.ts';

// One texture per edited floor. Sampling in world space keeps both sides of
// long walls independent, even when a mesh spans several rooms.
function makeField(
  plan: FloorPlan,
  lights: RoomLight[],
  width: number,
  height: number,
  step: number,
) {
  const size = 512;
  const data = new Uint8Array(size * size * 4).fill(100);
  for (const room of floorRooms(width, height, plan.walls, step)) {
    const light = lights.find((l) => inRoom(room, l));
    if (!light) continue;
    const gain = light.brightness * 100,
      warmth = light.warmth - 0.5;
    const r = Math.round(gain * (1 + warmth * 0.42)),
      g = Math.round(gain * (1 - Math.abs(warmth) * 0.18)),
      b = Math.round(gain * (1 - warmth * 0.54));
    for (const a of room.areas) {
      const x0 = Math.round((a.x * size) / width),
        x1 = Math.round(((a.x + a.width) * size) / width);
      const z0 = Math.round((a.z * size) / height),
        z1 = Math.round(((a.z + a.depth) * size) / height);
      for (let z = z0; z < z1; z++)
        for (let x = x0; x < x1; x++) {
          const i = (z * size + x) * 4;
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
        }
    }
  }
  const map = new DataTexture(data, size, size);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const apply = (shader: Shader) => {
    shader.uniforms.roomLightField = { value: map };
    shader.uniforms.roomScale = { value: new Vector2(1 / width, 1 / height) };
    shader.fragmentShader =
      'uniform sampler2D roomLightField;\nuniform vec2 roomScale;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `vec3 world = cameraPosition - vViewPosition * mat3(viewMatrix);
       outgoingLight *= texture2D(roomLightField, world.xz * roomScale + 0.5).rgb * 2.55;
       #include <opaque_fragment>`,
      );
  };
  return { map, apply };
}
export const RoomLighting = createContext<ReturnType<typeof makeField> | null>(null);
export function useRoomLighting(
  plan: FloorPlan,
  floor: number,
  lights: RoomLight[] | undefined,
  width: number,
  height: number,
  step: number,
) {
  const field = useMemo(() => {
    const local = lights?.filter((l) => l.floor === floor);
    return local?.length ? makeField(plan, local, width, height, step) : null;
  }, [plan, floor, lights, width, height, step]);
  useEffect(() => () => field?.map.dispose(), [field]);
  return field;
}
