import { TorusKnotGeometry } from 'three';

// A small original sculpture exported as binary, embedded JSON and JSON with a sidecar.
export function modelFixture() {
  const geo = new TorusKnotGeometry(0.55, 0.14, 80, 12, 2, 3);
  geo.computeBoundingBox();
  const pos = geo.attributes.position,
    normal = geo.attributes.normal,
    index = geo.index!;
  const parts = [pos, normal, index].map((a) => Buffer.from(a.array.buffer));
  const bin = Buffer.concat(parts);
  const base = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorFactor: [0.08, 0.54, 0.42, 1],
          metallicFactor: 0.35,
          roughnessFactor: 0.28,
        },
      },
    ],
    buffers: [{ byteLength: bin.length }],
    bufferViews: parts.map((buf, i) => ({
      buffer: 0,
      byteOffset: parts.slice(0, i).reduce((n, b) => n + b.length, 0),
      byteLength: buf.length,
      target: i === 2 ? 34963 : 34962,
    })),
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: pos.count,
        type: 'VEC3',
        min: geo.boundingBox!.min.toArray(),
        max: geo.boundingBox!.max.toArray(),
      },
      { bufferView: 1, componentType: 5126, count: normal.count, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: index.count, type: 'SCALAR' },
    ],
  };
  const raw = JSON.stringify(base);
  const json = Buffer.from(raw.padEnd(Math.ceil(raw.length / 4) * 4, ' '));
  const header = Buffer.alloc(20),
    chunk = Buffer.alloc(8);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + bin.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.write('JSON', 16);
  chunk.writeUInt32LE(bin.length);
  chunk.write('BIN', 4);
  const glb = Buffer.concat([header, json, chunk, bin]);
  const gltf = (uri = 'data:application/octet-stream;base64,' + bin.toString('base64')) =>
    Buffer.from(JSON.stringify({ ...base, buffers: [{ byteLength: bin.length, uri }] }));
  return { glb, gltf, bin };
}
