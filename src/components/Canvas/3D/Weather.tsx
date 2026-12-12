import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BufferAttribute,
  CanvasTexture,
  Color,
  FogExp2,
  DirectionalLight,
  HemisphereLight,
  MeshBasicMaterial,
} from 'three';
import type { Atmosphere } from '../../../lib/experience.ts';
import type { Courtyard } from '../../../utils/architecture.ts';
import { sunPosition } from '../../../utils/atmosphere.ts';

export function MovingFog({ amount, night }: { amount: number; night: boolean }) {
  const ref = useRef<FogExp2>(null!);
  useFrame(({ clock, invalidate }) => {
    const t = clock.elapsedTime;
    ref.current.density =
      (0.019 * amount + 0.046 * amount ** 3) *
      (1 + 0.09 * Math.sin(t * 0.41) + 0.05 * Math.cos(t * 0.74));
    invalidate();
  });
  return <fogExp2 ref={ref} attach="fog" args={[night ? '#26345e' : '#dce4e9', amount * 0.02]} />;
}

type Climate = {
  settings: Atmosphere;
  width: number;
  height: number;
  roof: number;
  base: number;
  courts?: Courtyard[];
};
export function Precipitation({ settings, width, height, roof, base, courts }: Climate) {
  const snow = settings.weather === 'snow';
  const flake = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const c = canvas.getContext('2d')!,
      gradient = c.createRadialGradient(16, 16, 2, 16, 16, 16);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(0.6, '#ffffffea');
    gradient.addColorStop(1, '#ffffff00');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 32, 32);
    return new CanvasTexture(canvas);
  }, []);
  useEffect(() => () => flake.dispose(), [flake]);
  const count = Math.ceil(settings.density * (snow ? 3200 : 4300));
  const field = useMemo(() => {
    const spots = [];
    for (let i = 0; i < count; i++) {
      const x = Math.random() * (width + 18) - 9,
        z = Math.random() * (height + 18) - 9;
      const outside = x < 0 || x > width || z < 0 || z > height;
      const inCourt = courts?.some(
        (c) => x > c.x + 0.1 && x < c.x + c.width - 0.1 && z > c.z + 0.1 && z < c.z + c.depth - 0.1,
      );
      const low = outside ? 0 : inCourt ? base : roof + 1.7;
      spots.push({
        x: x - width / 2,
        z: z - height / 2,
        low,
        start: Math.random() * (roof + 9 - low),
        rate: 0.78 + Math.random() * 0.4,
      });
    }
    return { spots, positions: new BufferAttribute(new Float32Array(count * (snow ? 3 : 6)), 3) };
  }, [count, width, height, base, roof, courts, snow]);
  useFrame(({ clock, invalidate }) => {
    const t = clock.elapsedTime;
    const { spots, positions } = field;
    for (let i = 0; i < count; i++) {
      const { x, z, low, start, rate } = spots[i];
      const y = roof + 9 - ((start + t * rate * (snow ? 0.83 : 7.7)) % (roof + 9 - low));
      if (snow)
        positions.setXYZ(i, x + Math.sin(t * rate + i) * 0.09, y, z + Math.sin(t + i) * 0.055);
      else {
        positions.setXYZ(i * 2, x, y, z);
        positions.setXYZ(i * 2 + 1, x - 0.024, y + 0.23, z);
      }
    }
    positions.needsUpdate = true;
    invalidate();
  });
  const geo = (
    <bufferGeometry>
      <primitive object={field.positions} attach="attributes-position" />
    </bufferGeometry>
  );
  return snow ? (
    <points key={count} frustumCulled={false} raycast={() => null} userData={{ weather: 'snow' }}>
      {geo}
      <pointsMaterial
        map={flake}
        color="#ffffff"
        transparent
        opacity={0.88}
        depthWrite={false}
        size={0.044}
      />
    </points>
  ) : (
    <lineSegments
      key={count}
      frustumCulled={false}
      raycast={() => null}
      userData={{ weather: 'rain' }}
    >
      {geo}
      <lineBasicMaterial transparent color="#b4d5ef" opacity={0.53} depthWrite={false} />
    </lineSegments>
  );
}

export function DaylightCycle({
  settings,
  span,
  brightness,
  sunlight,
  ambient,
}: {
  settings: Atmosphere;
  span: number;
  brightness: number;
  sunlight: number;
  ambient: number;
}) {
  const elapsed = useRef(0),
    shadowTime = useRef(-1);
  useEffect(() => {
    elapsed.current = 0;
    shadowTime.current = -1;
  }, [settings.hour, settings.minutes]);
  const palette = useMemo(
    () => ({
      night: new Color('#26345e'),
      day: new Color('#ffffff'),
      dawn: new Color('#ff9260'),
      moon: new Color('#a6bafa'),
    }),
    [],
  );
  useFrame(({ scene, gl, invalidate }, delta) => {
    elapsed.current += Math.min(0.1, delta);
    const p = sunPosition(settings, elapsed.current);
    const sun = scene.getObjectByName('Sun') as DirectionalLight;
    const sky = scene.getObjectByName('Horizon');
    const hemi = scene.getObjectByName('Ambient') as HemisphereLight;
    if (!sun || !hemi) return;
    const tint = palette;
    sun.intensity = brightness * sunlight * (0.22 + 0.78 * p.day);
    sun.color
      .copy(tint.moon)
      .lerp(tint.day, p.day)
      .lerp(tint.dawn, p.glow * 0.86);
    hemi.intensity = brightness * ambient * (0.26 + 0.74 * p.day);
    hemi.color
      .copy(tint.moon)
      .lerp(tint.day, p.day)
      .lerp(tint.dawn, p.glow * 0.55);
    if (sky && 'material' in sky)
      (sky.material as MeshBasicMaterial).color
        .copy(tint.night)
        .lerp(tint.day, p.day)
        .lerp(tint.dawn, p.glow * 0.57);
    scene.fog?.color
      .copy(tint.night)
      .lerp(tint.day, p.day)
      .lerp(tint.dawn, p.glow * 0.45);
    if (elapsed.current - shadowTime.current > 0.12) {
      const reach = 2 * span * Math.cos(p.altitude);
      sun.position.set(
        reach * Math.cos(p.angle),
        2 * span * Math.sin(p.altitude),
        reach * Math.sin(p.angle),
      );
      gl.shadowMap.needsUpdate = true;
      shadowTime.current = elapsed.current;
    }
    invalidate();
  });
  return null;
}
