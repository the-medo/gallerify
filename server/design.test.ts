import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { modelFixture } from '../scripts/model-fixture.ts';
import {
  defaultLamp,
  defaults,
  isLamp,
  type Furnishing,
  type ObjectKind,
} from '../src/lib/experience.ts';
import { defaultGallerySetup, migrateGallerySetup } from '../src/lib/gallery.ts';
import { exhibitionScene, worksInScene } from '../src/lib/publication.ts';
import { adjust, align, copies, unchanged } from '../src/utils/arrangeObjects.ts';
import { moveItem } from '../src/utils/directEditing.ts';
import { degreesOf, footprint, maxDrop, shape } from '../src/utils/furnishing.ts';
import { captureLight, recallLight } from '../src/utils/lightPresets.ts';
import { navigation } from '../src/utils/navigation.ts';
import { gallerySetupSchema } from './galleries.ts';
import { inspectModel } from './models.ts';

const piece = (kind: ObjectKind, props: Partial<Furnishing> = {}): Furnishing => ({
  id: crypto.randomUUID(),
  kind,
  rotated: false,
  floor: 0,
  x: 6,
  z: 4.5,
  ...(isLamp(kind) ? { lamp: defaultLamp(kind) } : {}),
  ...props,
});
const scene = (...objects: Furnishing[]) => ({
  ...defaultGallerySetup(),
  experience: { ...defaults, objects },
});

test('legacy turns and arbitrary angles have the same orientation in the plan and the scene', () => {
  const bench = piece('bench', { rotated: true, flipped: true });
  assert.equal(degreesOf(bench), 270);
  const next = adjust([bench], { ...unchanged, turn: -935, scale: 1.28, rise: 0.3 })[0];
  assert.equal(next.angle, 55);
  assert.equal(next.lift, 0.3);
  assert.equal(next.scale, 1.28);
  const rect = footprint(next);
  const poly = shape(next);
  assert.ok(Math.abs(rect.x - Math.min(...poly.map((p) => p.x))) < 1e-7);
  assert.ok(Math.abs(rect.z + rect.depth - Math.max(...poly.map((p) => p.z))) < 1e-7);
  assert.deepEqual(migrateGallerySetup({ ...scene(bench), schemaVersion: 8 }), scene(bench));
});

test('a group follows its active member, and duplicated groups keep independent IDs and shared media', () => {
  const groupId = crypto.randomUUID();
  const a = piece('custom', { groupId, modelId: crypto.randomUUID(), x: 5 });
  const b = piece('lantern', { groupId, x: 7 });
  const c = piece('plant', { x: 4, z: 2 });
  const moved = moveItem(scene(a, b, c), { ...a, x: 6, angle: 90 });
  assert.ok(typeof moved !== 'string');
  const items = moved.experience.objects;
  assert.equal(items[1].x, 6);
  assert.equal(items[1].z, 2.5);
  assert.equal(items[1].angle, 90);
  assert.deepEqual(items[2], c);
  const clone = copies(items);
  assert.notEqual(clone[0].groupId, groupId);
  assert.equal(clone[0].groupId, clone[1].groupId);
  assert.equal(clone[2].groupId, undefined);
  assert.equal(clone[0].modelId, a.modelId);
  assert.equal(new Set([...items, ...clone].map((o) => o.id)).size, 6);
  assert.equal(typeof moveItem(scene(a, b, c), { ...a, x: 11 }), 'string');
});

test('alignment respects rotated edges, and spacing preserves the outer centers', () => {
  const pieces = [
    piece('easel', { x: 3, angle: 45 }),
    piece('sofa', { x: 9 }),
    piece('lantern', { x: 5 }),
  ];
  const edges = align(pieces, 'Left').map((o) => footprint(o).x);
  assert.ok(Math.max(...edges) - Math.min(...edges) < 0.00011);
  assert.deepEqual(
    align(pieces, 'Space X').map((o) => o.x),
    [3, 6, 9],
  );
  assert.equal(pieces[2].x, 5);
});

test('display art has a reachable front view and only compatible surfaces can hold media', () => {
  const artworkId = crypto.randomUUID(),
    modelId = crypto.randomUUID();
  for (const kind of ['panel', 'easel', 'pedestal', 'vitrine'] as const) {
    const item = piece(kind, { artworkId, angle: 90, lift: 0.2, glow: 0.5 });
    const setup = gallerySetupSchema.parse(scene(item));
    const view = navigation(setup).workView(item.id);
    assert.ok(view && view.x > 0);
    const stop = { placementId: item.id, caption: '', seconds: 5 };
    assert.deepEqual(navigation(setup).stopView(stop), view);
    assert.deepEqual(navigation(setup).stopView({ ...stop, view }), view);
    assert.equal(
      navigation(setup).stopView({ ...stop, view: { ...view, yaw: view.yaw + Math.PI } }),
      null,
    );
    assert.deepEqual(worksInScene(exhibitionScene(setup)), [{ id: item.id, artworkId }]);
  }
  for (const item of [
    piece('bench', { artworkId }),
    piece('panel', { modelId }),
    piece('pedestal', { modelId, artworkId }),
    piece('panel', { lift: 1 }),
    piece('custom', { modelId, glow: 4 }),
  ]) {
    assert.equal(gallerySetupSchema.safeParse(scene(item)).success, false);
  }
});

test('hanging heights respect headroom and saved presets restore only matching lamps', () => {
  const ring = piece('ring');
  const max = maxDrop(ring, 2.6);
  const saved = { ...ring, lamp: { ...ring.lamp!, drop: max, shadows: false } };
  const setup = scene(saved);
  gallerySetupSchema.parse(setup);
  const lowered = adjust([saved], { ...unchanged, rise: -0.01 });
  assert.equal(gallerySetupSchema.safeParse(scene(...lowered)).success, false);
  const preset = captureLight(setup, 'Preview');
  const added = piece('tripod', { x: 4 });
  const current = scene({ ...ring, lamp: { ...ring.lamp!, on: false } }, added);
  const restored = recallLight(current, preset);
  assert.ok(typeof restored !== 'string');
  assert.deepEqual(restored.experience.objects, [saved, added]);
  const privateSetup = gallerySetupSchema.parse({
    ...setup,
    experience: { ...setup.experience, presets: [preset] },
  });
  assert.equal(exhibitionScene(privateSetup).experience!.presets, undefined);
  assert.equal(privateSetup.experience!.presets!.length, 1);
});

test('glTF imports allow embedded images and nested meshes, and check scene, texture and geometry limits', async () => {
  const { gltf } = modelFixture();
  const doc = JSON.parse(gltf().toString());
  doc.nodes = [{ children: [1] }, { mesh: 0 }];
  const texture = async (width: number) =>
    'data:image/png;base64,' +
    (
      await sharp({ create: { width, height: 12, channels: 3, background: 'red' } })
        .png()
        .toBuffer()
    ).toString('base64');
  doc.images = [{ uri: await texture(16) }];
  const inspect = () => inspectModel(Buffer.from(JSON.stringify(doc)));
  assert.equal(await inspect(), 'gltf');
  doc.images = [{ uri: await texture(4097) }];
  await assert.rejects(inspect, /4096/);
  doc.images = [{ uri: 'https://example.invalid/texture.png' }];
  await assert.rejects(inspect);
  delete doc.images;
  doc.scenes = [{}, { nodes: [0] }];
  await assert.rejects(inspect, /default scene/);
  doc.scene = 1;
  doc.accessors[0].count = 600001;
  await assert.rejects(inspect, /triangles/);
});
