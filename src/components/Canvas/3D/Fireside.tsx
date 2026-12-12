import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Group, PointLight } from 'three';
import { Block } from './Parts.tsx';
import SurfaceMaterial from './SurfaceMaterial.tsx';

function Flame({
  x,
  y,
  z,
  size,
  index,
}: {
  x: number;
  y: number;
  z: number;
  size: number;
  index: number;
}) {
  const group = useRef<Group>(null!);
  const uniforms = useMemo(() => ({ phase: { value: index } }), [index]);
  useFrame(({ clock, invalidate }) => {
    const a = clock.elapsedTime * 7 + index * 42;
    uniforms.phase.value = a;
    const flicker = 1 + 0.14 * Math.sin(a) + 0.11 * Math.sin(a * 2.7) + 0.09 * Math.sin(a * 5.2);
    group.current.scale.set(size / flicker, size * flicker, size);
    group.current.rotation.z = 0.1 * Math.cos(a * 1.6) + 0.14 * Math.sin(a * 0.84);
    invalidate();
  });
  return (
    <group ref={group} position={[x, y, z]} userData={{ flame: true }}>
      <mesh>
        <sphereGeometry args={[1, 14, 14]} />
        <shaderMaterial
          transparent
          depthWrite={false}
          toneMapped={false}
          uniforms={uniforms}
          vertexShader={`
         uniform float phase;
         varying float h;
         varying float facing;
         void main() {
           h=position.y*.5+.5;
           vec3 p=vec3(position.x,0.,position.z)*(.275-.212*h);
           p.y=h-.035;
           p.x+=h*h*(sin(phase*1.1-h*6.)*.112+sin(phase*.82)*.055);
           p.z+=h*h*sin(phase+h*2.)*.05;
           vec4 v=modelViewMatrix*vec4(p,1.);
           facing=abs(dot(normalize(normalMatrix*normal),normalize(-v.xyz)));
           gl_Position=projectionMatrix*v;
         }`}
          fragmentShader={`
         varying float h;
         varying float facing;
         void main(){
           float edge=smoothstep(.03,.63,facing);
           vec3 warm=mix(vec3(1.,.092,.009),vec3(1.,.55,.055),edge);
           vec3 col=mix(warm,vec3(1.,.97,.64),smoothstep(.26,.65,facing)*(1.-smoothstep(.23,.64,h)));
           gl_FragColor=vec4(col,(.56+.44*edge)*(1.-smoothstep(.53,1.,h)));
           #include <colorspace_fragment>
         }`}
        />
      </mesh>
    </group>
  );
}
export default function Fireside({
  finish,
  candles,
  illuminate,
}: {
  finish: string;
  candles: boolean;
  illuminate: boolean;
}) {
  const bulb = useRef<PointLight>(null);
  useFrame(({ clock }) => {
    if (bulb.current)
      bulb.current.intensity =
        (candles ? 0.26 : 2.4) *
        (1 + 0.12 * Math.sin(clock.elapsedTime * 9) + 0.055 * Math.cos(clock.elapsedTime * 21));
  });
  return (
    <>
      {illuminate && (
        <pointLight
          ref={bulb}
          position={candles ? [0, 0.42, 0] : [0, 0.58, 0.34]}
          distance={candles ? 1.7 : 3.2}
          color="#ff9940"
          decay={1.6}
        />
      )}
      {candles ? (
        <group>
          <mesh position-y={0.016}>
            <cylinderGeometry args={[0.21, 0.18, 0.032, 40]} />
            <SurfaceMaterial color="#b78446" metalness={0.63} />
          </mesh>
          {[
            [0.069, 0.055, 0.16],
            [-0.086, 0.024, 0.267],
            [0.032, -0.092, 0.328],
          ].map(([x, z, h], i) => (
            <group position={[x, 0.031, z]} key={i}>
              <mesh position-y={h / 2} castShadow>
                <cylinderGeometry args={[0.053, 0.055, h, 24]} />
                <SurfaceMaterial color={finish} />
              </mesh>
              <Block at={[0, h + 0.009, 0]} size={[0.005, 0.022, 0.005]} color="#402d1d" />
              <Flame index={i} x={0} z={0} y={h + 0.009} size={0.063} />
            </group>
          ))}
        </group>
      ) : (
        <group>
          <Block at={[0, 0.58, -0.18]} size={[1.48, 1.12, 0.14]} color="#2f201e" />
          <Block at={[0, 0.067, 0]} size={[1.65, 0.134, 0.58]} color={finish} />
          <Block at={[0, 1.275, 0]} size={[1.65, 0.15, 0.58]} color={finish} />
          <Block at={[0, 1.08, 0]} size={[1.53, 0.237, 0.46]} color={finish} />
          <Block at={[0, 1.185, 0]} size={[1.56, 0.022, 0.51]} color="#b58a54" metal={0.5} />
          {[-1, 1].map((n) => (
            <group key={n}>
              <Block at={[n * 0.635, 0.556, 0]} size={[0.24, 0.85, 0.46]} color={finish} />
              {[-1, 0, 1].map((m) => (
                <Block
                  key={m}
                  at={[n * 0.635 + m * 0.055, 0.556, 0.233]}
                  size={[0.023, 0.72, 0.035]}
                  color={finish}
                />
              ))}
              <mesh position={[0, 0.197, 0.082 * n + 0.058]} rotation={[0, 0.15 * n, 1.56]}>
                <cylinderGeometry args={[0.069, 0.076, 0.95, 9]} />
                <SurfaceMaterial color="#4d2819" />
              </mesh>
            </group>
          ))}
          {Array.from({ length: 11 }, (_, i) => (
            <Flame
              key={i}
              x={(i - 5) * 0.084}
              y={0.217}
              z={0.062 + 0.06 * (i % 2)}
              index={i}
              size={0.238 + 0.18 * (1 - Math.abs(i - 5) / 5) + 0.086 * Math.sin(i * 7)}
            />
          ))}
          <Block at={[0, 0.29, 0.227]} size={[1.05, 0.029, 0.034]} color="#231d18" />
        </group>
      )}
    </>
  );
}
