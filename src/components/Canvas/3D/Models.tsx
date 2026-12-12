import { DoubleSide, Vector2 } from 'three';
import type { Furnishing } from '../../../lib/experience.ts';
import { models } from '../../../lib/models.ts';
import { Block, Drum, Oval, Pipe, Rod } from './Parts.tsx';
import SurfaceMaterial from './SurfaceMaterial.tsx';

const brass = '#bb904d',
  dark = '#343331',
  oak = '#94603d',
  linen = '#ebdfc9',
  sides = [-1, 1];
const books = ['#385255', '#c16b50', '#d1ab66', '#e5dbbe', '#767a59', '#453049'];
function Feet({ x, z, h }: { x: number; z: number; h: number }) {
  return sides.flatMap((a) =>
    sides.map((b) => (
      <Rod
        key={a + ',' + b}
        a={[a * x, 0.008, b * z]}
        b={[a * x * 0.88, h, b * z * 0.84]}
        r={0.027}
        color={dark}
      />
    )),
  );
}

function Vase({ finish }: { finish: string }) {
  const profile = [
    [0, 0],
    [0.19, 0],
    [0.2, 0.06],
    [0.16, 0.11],
    [0.205, 0.18],
    [0.29, 0.37],
    [0.32, 0.56],
    [0.306, 0.7],
    [0.25, 0.84],
    [0.148, 0.98],
    [0.118, 1.08],
    [0.118, 1.21],
    [0.16, 1.25],
    [0.16, 1.3],
    [0.13, 1.3],
    [0.1, 1.21],
    [0.09, 1.04],
    [0, 0.91],
  ].map(([x, y]) => new Vector2(x, y));
  return (
    <>
      <mesh castShadow receiveShadow>
        <latheGeometry args={[profile, 44]} />
        <SurfaceMaterial color={finish} roughness={0.44} side={DoubleSide} />
      </mesh>
      {sides.map((n) => (
        <Pipe
          key={n}
          r={0.027}
          points={[
            [n * 0.116, 1.16, 0],
            [n * 0.32, 1.17, 0],
            [n * 0.36, 1.05, 0],
            [n * 0.27, 0.8, 0],
          ]}
          color={finish}
        />
      ))}
      {[0.54, 0.6, 0.66].map((y) => (
        <mesh key={y} position-y={y} rotation-x={Math.PI / 2}>
          <torusGeometry args={[y > 0.6 ? 0.311 : 0.318, 0.009, 8, 44]} />
          <SurfaceMaterial color={brass} metalness={0.46} />
        </mesh>
      ))}
    </>
  );
}

export default function Model({ item }: { item: Furnishing }) {
  const { kind } = item,
    finish = item.finish ?? models[kind].finish;
  switch (kind) {
    case 'chair':
    case 'sofa': {
      const count = kind === 'chair' ? 1 : 3,
        w = kind === 'chair' ? 0.88 : 2.06,
        seat = (w - 0.27) / count;
      return (
        <>
          <Feet x={w / 2 - 0.078} z={0.345} h={0.22} />
          <Block at={[0, 0.207, 0]} size={[w - 0.062, 0.176, 0.8]} round={0.05} color={finish} />
          <Block
            at={[0, 0.53, -0.328]}
            size={[w - 0.036, 0.61, 0.18]}
            round={0.066}
            color={finish}
          />
          {sides.map((n) => (
            <Block
              key={n}
              at={[n * (w / 2 - 0.066), 0.437, 0]}
              size={[0.132, 0.41, 0.8]}
              round={0.056}
              color={finish}
            />
          ))}
          {Array.from({ length: count }, (_, i) => (
            <group position-x={(i - (count - 1) / 2) * seat} key={i}>
              <Block
                at={[0, 0.362, 0.084]}
                size={[seat - 0.008, 0.151, 0.669]}
                round={0.055}
                color={finish}
              />
              <group position={[0, 0.646, -0.178]} rotation-x={-0.185}>
                <Block
                  at={[0, 0, 0]}
                  size={[seat - 0.008, 0.485, 0.18]}
                  round={0.074}
                  color={finish}
                />
                {sides.map((n) => (
                  <Oval
                    key={n}
                    at={[seat * 0.21 * n, 0.032, 0.09]}
                    size={[0.017, 0.017, 0.007]}
                    color={finish}
                  />
                ))}
              </group>
            </group>
          ))}
          {count > 1 && (
            <group position={[-0.69, 0.597, 0.034]} rotation={[-0.23, 0.25, 0.19]}>
              <Block at={[0, 0, 0]} size={[0.36, 0.355, 0.144]} round={0.069} color={linen} />
            </group>
          )}
        </>
      );
    }
    case 'ottoman':
      return (
        <>
          <Drum at={[0, 0.055, 0]} h={0.11} r={0.297} color={brass} metal={0.5} />
          <Drum at={[0, 0.244, 0]} h={0.315} r={0.36} color={finish} />
          <Oval at={[0, 0.394, 0]} size={[0.36, 0.066, 0.36]} color={finish} />
          {[0.112, 0.384].map((y) => (
            <mesh key={y} position-y={y} rotation-x={Math.PI / 2}>
              <torusGeometry args={[0.361, 0.007, 8, 44]} />
              <SurfaceMaterial color={linen} />
            </mesh>
          ))}
        </>
      );
    case 'coffeeTable':
      return (
        <>
          <Feet x={0.51} z={0.264} h={0.342} />
          <Block at={[0, 0.337, 0]} size={[1.16, 0.07, 0.63]} round={0.028} color={finish} />
          {[0, 1, 2].map((n) => (
            <group key={n} position={[0.203, 0.387 + 0.03 * n, -0.03]} rotation-y={0.25 - n * 0.19}>
              <Block at={[0, 0, 0]} size={[0.25, 0.029, 0.318]} color={books[n]} />
              <Block at={[0.009, 0, 0.002]} size={[0.235, 0.02, 0.317]} color={linen} />
            </group>
          ))}
        </>
      );
    case 'bistro':
      return (
        <>
          <Drum at={[0, 0.028, 0]} h={0.056} r={0.192} base={0.248} color={dark} />
          <Drum at={[0, 0.382, 0]} h={0.681} r={0.043} color={dark} />
          <Drum at={[0, 0.708, 0]} h={0.078} r={0.195} base={0.04} color={brass} metal={0.46} />
          <Drum at={[0, 0.755, 0]} h={0.049} r={0.4} color={finish} />
        </>
      );
    case 'panel':
      return (
        <>
          <Block at={[0, 1.18, 0]} size={[1.65, 1.84, 0.086]} color={finish} round={0.021} />
          {sides.map((n) => (
            <group key={n} position-x={n * 0.59}>
              <Block at={[0, 0.154, 0]} size={[0.048, 0.28, 0.051]} color={brass} />
              <Block at={[0, 0.022, 0]} size={[0.216, 0.044, 0.48]} round={0.015} color={dark} />
            </group>
          ))}
        </>
      );
    case 'vitrine':
      return (
        <>
          <Block at={[0, 0.385, 0]} size={[1.075, 0.77, 0.55]} color={finish} />
          <Block at={[0, 0.781, 0]} size={[1.14, 0.056, 0.61]} color={linen} />
          {!item.artworkId && !item.modelId && (
            <group position-y={0.814} scale={0.436}>
              <Vase finish="#366369" />
            </group>
          )}
          <mesh position-y={1.119}>
            <boxGeometry args={[1.11, 0.627, 0.585]} />
            <meshPhongMaterial
              color="#b4e3e3"
              transparent
              opacity={0.145}
              shininess={78}
              depthWrite={false}
              side={DoubleSide}
            />
          </mesh>
          {sides.flatMap((a) =>
            sides.map((b) => (
              <Rod
                key={a + ',' + b}
                a={[a * 0.556, 0.792, b * 0.294]}
                b={[a * 0.556, 1.432, b * 0.294]}
                r={0.01}
                color={brass}
              />
            )),
          )}
          {[0.806, 1.433].map((y) => (
            <group key={y}>
              {sides.map((n) => (
                <group key={n}>
                  <Block at={[0, y, 0.294 * n]} size={[1.126, 0.018, 0.018]} color={brass} />
                  <Block at={[0.556 * n, y, 0]} size={[0.018, 0.018, 0.59]} color={brass} />
                </group>
              ))}
            </group>
          ))}
        </>
      );
    case 'easel':
      return (
        <>
          <Rod a={[0, 0.009, -0.345]} b={[0, 1.56, -0.036]} r={0.032} color={oak} />
          {sides.map((n) => (
            <Rod
              key={n}
              a={[0.35 * n, 0.01, 0.28]}
              b={[n * 0.032, 1.63, -0.03]}
              r={0.033}
              color={oak}
            />
          ))}
          <group position={[0, 1.009, 0.143]} rotation-x={-0.187}>
            <Block at={[0, 0, -0.077]} size={[0.074, 1.54, 0.056]} color={oak} />
            <Block at={[0, -0.5, 0]} size={[0.85, 0.055, 0.166]} color={oak} />
            <Block at={[0, 0, 0]} size={[0.682, 0.943, 0.04]} color={linen} />
            {!item.artworkId && (
              <>
                <mesh position={[-0.1, 0.207, 0.022]}>
                  <circleGeometry args={[0.142, 36]} />
                  <SurfaceMaterial color={finish} />
                </mesh>
                <Block at={[0.113, -0.157, 0.022]} size={[0.319, 0.448, 0.005]} color="#375351" />
                <mesh position={[-0.116, -0.378, 0.028]}>
                  <circleGeometry args={[0.17, 32, 0, Math.PI]} />
                  <SurfaceMaterial color={finish} />
                </mesh>
              </>
            )}
          </group>
        </>
      );
    case 'desk':
      return (
        <>
          <Block at={[0, 0.461, 0]} size={[1.8, 0.922, 0.62]} color={dark} />
          {Array.from({ length: 22 }, (_, n) => (
            <Block
              key={n}
              at={[(n - 10.5) * 0.081, 0.485, 0.329]}
              size={[0.065, 0.822, 0.05]}
              color={finish}
            />
          ))}
          <Block at={[0, 0.915, 0]} size={[1.92, 0.083, 0.75]} color={linen} round={0.026} />
          <Block at={[-0.5, 1.01, 0]} size={[0.053, 0.14, 0.08]} color={dark} />
          <Block at={[-0.5, 1.074, 0]} size={[0.33, 0.17, 0.036]} color={dark} round={0.015} />
          <Block at={[0.472, 1.02, 0.216]} size={[0.26, 0.13, 0.06]} color={brass} metal={0.5} />
        </>
      );
    case 'barrier':
      return (
        <>
          {sides.map((n) => (
            <group key={n} position-x={0.69 * n}>
              <Drum
                at={[0, 0.032, 0]}
                r={0.107}
                base={0.167}
                h={0.064}
                color={brass}
                metal={0.63}
              />
              <Drum at={[0, 0.49, 0]} r={0.026} base={0.039} h={0.9} color={brass} metal={0.6} />
              <Oval at={[0, 0.94, 0]} size={[0.07, 0.07, 0.07]} color={brass} metal={0.6} />
            </group>
          ))}
          <Pipe
            r={0.032}
            color={finish}
            points={[
              [-0.69, 0.906, 0],
              [-0.34, 0.666, 0],
              [0, 0.63, 0],
              [0.34, 0.666, 0],
              [0.69, 0.906, 0],
            ]}
          />
        </>
      );
    case 'bookcase':
      return (
        <>
          <Block at={[0, 0.932, -0.19]} size={[1.26, 1.85, 0.05]} color={finish} />
          {sides.map((n) => (
            <Block key={n} at={[n * 0.605, 0.932, 0]} size={[0.05, 1.85, 0.426]} color={finish} />
          ))}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <group key={i} position-y={0.08 + i * 0.35}>
              <Block at={[0, 0, 0]} size={[1.18, 0.05, 0.415]} color={finish} />
              {i < 5 &&
                Array.from({ length: 8 + (i % 3) }, (_, n) => {
                  const h = 0.2 + ((i + n * 7) % 5) * 0.023;
                  return (
                    <Block
                      key={n}
                      at={[(i % 2 ? 1 : -1) * (0.535 - n * 0.088), 0.025 + h / 2, 0.006]}
                      size={[0.082, h, 0.295]}
                      color={books[(i * 2 + n) % books.length]}
                    />
                  );
                })}
            </group>
          ))}
        </>
      );
    case 'olive':
    case 'cactus':
      return (
        <>
          <Drum at={[0, 0.224, 0]} r={0.286} base={0.21} h={0.448} color={finish} />
          <Drum at={[0, 0.413, 0]} r={0.308} h={0.086} color={finish} />
          <Drum at={[0, 0.458, 0]} r={0.267} h={0.01} color="#493526" />
          {kind === 'olive' ? (
            <>
              <Pipe
                points={[
                  [0, 0.44, 0],
                  [0.062, 1.02, 0.032],
                  [-0.097, 1.48, 0.013],
                  [0.04, 1.8, 0],
                ]}
                r={0.046}
                color="#74533b"
              />
              {Array.from({ length: 11 }, (_, n) => {
                const h = 1.214 + n * 0.055,
                  x = 0.32 - n * 0.017;
                return (
                  <group key={n} rotation-y={n * 2.4}>
                    <Rod a={[0, h - 0.23, 0]} b={[x, h, 0]} r={0.018} color="#74533b" />
                    <group position={[x, h, 0]} rotation-z={0.4}>
                      <Oval
                        at={[0, 0, 0]}
                        size={[0.226, 0.141, 0.174]}
                        color={['#50603b', '#76844a', '#9a9e60'][n % 3]}
                      />
                      {[-1, 1].map((m) => (
                        <Oval
                          key={m}
                          at={[0.06, 0.062, 0.112 * m]}
                          size={[0.135, 0.098, 0.12]}
                          color={n % 2 ? '#899559' : '#667b46'}
                        />
                      ))}
                    </group>
                  </group>
                );
              })}
            </>
          ) : (
            <>
              <Drum at={[0, 0.966, 0]} r={0.119} base={0.094} h={1.02} color="#417359" />
              <Oval at={[0, 1.47, 0]} size={[0.119, 0.12, 0.119]} color="#417359" />
              {sides.map((n) => (
                <group key={n} position-y={0.108 * n}>
                  <Pipe
                    r={0.084}
                    points={[
                      [0, 0.817, 0],
                      [0.264 * n, 0.83, 0],
                      [n * 0.31, 0.919, 0],
                      [n * 0.31, 1.187, 0],
                    ]}
                    color="#568555"
                  />
                  <Oval at={[n * 0.31, 1.187, 0]} size={[0.084, 0.084, 0.084]} color="#568555" />
                  <Oval at={[n * 0.335, 1.26, 0]} size={[0.051, 0.042, 0.049]} color="#da7653" />
                </group>
              ))}
            </>
          )}
        </>
      );
    case 'arch':
      return (
        <>
          <Block at={[0, 0.081, 0]} size={[1.06, 0.162, 0.52]} color={linen} />
          {sides.map((n) => (
            <Drum
              key={n}
              at={[n * 0.393, 0.684, 0]}
              r={0.123}
              h={1.064}
              color={finish}
              metal={0.34}
            />
          ))}
          <mesh position-y={1.216} castShadow>
            <torusGeometry args={[0.393, 0.123, 32, 40, Math.PI]} />
            <SurfaceMaterial color={finish} metalness={0.34} />
          </mesh>
          <Rod a={[0, 1.519, 0]} b={[0, 1.033, 0]} r={0.01} color={brass} />
          <Oval at={[0, 0.922, 0]} size={[0.15, 0.15, 0.15]} color={brass} metal={0.6} />
        </>
      );
    case 'stones':
      return (
        <>
          {[
            [0.188, 0.455, 0.19],
            [0.532, 0.345, 0.166],
            [0.813, 0.38, 0.136],
            [1.106, 0.227, 0.171],
            [1.386, 0.145, 0.132],
          ].map(([y, r, h], i) => (
            <group
              key={i}
              position={[i % 2 ? 0.052 : -0.012, y, 0]}
              rotation-z={i % 2 ? 0.1 : -0.09}
            >
              <Oval
                at={[0, 0, 0]}
                size={[r, h, r * 0.82]}
                color={[finish, linen, dark, finish, brass][i]}
                metal={i === 4 ? 0.52 : 0}
              />
            </group>
          ))}
        </>
      );
    case 'amphora':
      return <Vase finish={finish} />;
  }
}
