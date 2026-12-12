import { curateExhibition, colorFamily } from '../src/utils/curation.ts';
import {
  alignPiece,
  alignItem,
  moveItem,
  movePiece,
  resizePiece,
} from '../src/utils/directEditing.ts';
import { tourLeg } from '../src/utils/tour.ts';
import { daylight, moods } from '../src/lib/studio.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { gallerySetupSchema } from './galleries.ts';
import { defaults, type Furnishing } from '../src/lib/experience.ts';
import type { Artwork } from '../src/lib/artwork.ts';
import { defaultGallerySetup, migrateGallerySetup } from '../src/lib/gallery.ts';
import { exhibitionScene } from '../src/lib/publication.ts';
import { gallerySetupFrom, useStore } from '../src/store/store.ts';
import { placementIssue, placementsOverlap } from '../src/utils/artworkGeometry.ts';
import { addUpperFloor, buildingIssue } from '../src/utils/building.ts';
import { wallDisplays } from '../src/utils/displays.ts';
import { floorsOf, stairRect } from '../src/utils/floors.ts';
import { generateExhibition } from '../src/utils/generateExhibition.ts';
import { navigation, clearLine } from '../src/utils/navigation.ts';

function works(count: number) {
  const artworks: Record<string, Artwork> = {};
  for (let i = 0; i < count; i++) {
    const id = crypto.randomUUID();
    artworks[id] = {
      id,
      title: 'Study ' + i,
      description: '',
      medium: 'Oil',
      year: 2026,
      physicalWidth: null,
      physicalHeight: null,
      pixelWidth: i % 2 ? 600 : 900,
      pixelHeight: i % 2 ? 900 : 600,
      mediaVersion: crypto.randomUUID(),
      bytes: 100,
      createdAt: 0,
    };
  }
  return artworks;
}

test('all styles hang 30 mixed images with valid frames, cover, stops, geometry and versioned public data', () => {
  const art = works(30),
    ids = Object.keys(art);
  for (const style of ['minimal', 'salon', 'modern'] as const) {
    const plan = generateExhibition(art, ids, style);
    const { setup } = plan;
    assert.deepEqual(plan, generateExhibition(art, ids, style));
    assert.deepEqual(plan.skipped, []);
    assert.equal(setup.placements.length, 30);
    assert.equal(plan.cover, setup.placements[0]);
    assert.equal(
      setup.placements[0].frame?.style,
      style === 'minimal' ? 'black' : style === 'salon' ? 'gold' : undefined,
    );
    assert.equal(setup.tour!.length, 30);
    const saved = gallerySetupSchema.parse(setup);
    const scene = exhibitionScene(saved);
    assert.equal(scene.schemaVersion, 12);
    const nav = navigation(scene);
    assert.ok(scene.tour!.every((stop) => nav.stopView(stop)));
    const walls = Object.fromEntries(scene.walls.map((w) => [w.id, w]));
    const labels = wallDisplays(scene, floorsOf(scene)[0], 0, true);
    assert.ok(labels.length > 0);
    const pieces = [...scene.placements, ...labels.map((d) => d.anchor)];
    for (const [i, p] of pieces.entries()) {
      assert.equal(placementIssue(p, walls), null);
      assert.ok(!pieces.slice(i + 1).some((q) => placementsOverlap(p, q, walls)));
    }
    assert.equal(wallDisplays(scene, floorsOf(scene)[0], 0, false).length, 0);
  }
});
test('generation reports oversized work, respects selection and is a single undoable replacement even upstairs', () => {
  const art = works(3),
    ids = Object.keys(art);
  art[ids[0]].physicalWidth = 22;
  const { setup, skipped } = generateExhibition(art, ids.slice(0, 2), 'minimal');
  assert.deepEqual(
    skipped.map((x) => x.id),
    [ids[0]],
  );
  assert.deepEqual(
    setup.placements.map((p) => p.artworkId),
    [ids[1]],
  );
  const s = useStore.getState();
  s.restoreSetup(addUpperFloor(defaultGallerySetup()));
  s.switchFloor(1);
  const snapshot = () => JSON.stringify(gallerySetupFrom(useStore.getState()));
  const before = snapshot();
  s.applyExhibition(setup);
  const after = snapshot();
  assert.equal(useStore.getState().activeFloor, 0);
  s.undo();
  assert.equal(snapshot(), before);
  assert.equal(useStore.getState().activeFloor, 1);
  s.redo();
  assert.equal(snapshot(), after);
});
const bench: Furnishing = {
  id: crypto.randomUUID(),
  floor: 0,
  x: 6,
  z: 4.5,
  rotated: false,
  kind: 'bench',
};
test('furniture blocks manual walking, click routes go around it, invalid collisions are rejected', () => {
  const scene = { ...defaultGallerySetup(), experience: { ...defaults, objects: [bench] } };
  const nav = navigation(scene),
    from = { x: 0, z: 2, y: 1.6 },
    to = { x: 0, z: -2 };
  assert.equal(buildingIssue(scene), null);
  assert.ok(!nav.reachable({ x: 0, z: 0 }));
  assert.ok(nav.move(from, { x: 0, z: -4 }).z > 0.4);
  const path = nav.path(from, to)!;
  assert.ok(path.length > 1);
  for (const [i, p] of path.entries()) assert.ok(clearLine(path[i - 1] ?? from, p, nav.space));
  for (const extra of [
    { ...bench, x: 0 },
    { ...bench, x: 5.7 },
    { ...bench, floor: 1 },
    { ...bench, x: 3, z: 1 },
  ]) {
    assert.ok(
      !gallerySetupSchema.safeParse({
        ...scene,
        experience: { ...defaults, objects: [bench, { ...extra, id: crypto.randomUUID() }] },
      }).success,
    );
  }
  const upstairs = addUpperFloor(scene),
    r = stairRect(upstairs.upperFloors![0].stair);
  assert.ok(
    buildingIssue({
      ...upstairs,
      experience: {
        ...defaults,
        objects: [{ ...bench, x: r.x + r.width / 2, z: r.z + r.depth / 2, floor: 1 }],
      },
    }),
  );
});
test('chapter panels and windows avoid artwork, snapshots preserve text and floor removal prunes decor', () => {
  const old = migrateGallerySetup({ ...defaultGallerySetup(), schemaVersion: 4 });
  assert.equal(old.experience, undefined);
  const plan = addUpperFloor(old);
  const chapter = { floor: 1, x: 6, z: 3, name: 'Coast', description: 'Dusk', quote: 'Sea air' };
  plan.experience = {
    ...defaults,
    windows: true,
    chapters: [chapter],
    artist: 'Ada',
    introduction: 'A welcome',
    objects: [{ ...bench, floor: 1 }],
  };
  const scene = exhibitionScene(gallerySetupSchema.parse(plan));
  assert.deepEqual(scene.experience, plan.experience);
  const [ground, upper] = floorsOf(scene);
  const downstairs = wallDisplays(scene, ground, 0, false);
  assert.ok(downstairs.some((d) => d.text === 'A welcome'));
  assert.ok(downstairs.some((d) => d.kind === 'window'));
  assert.ok(wallDisplays(scene, upper, 1, false).some((d) => d.quote === 'Sea air'));
  const s = useStore.getState();
  s.restoreSetup(plan);
  s.removeTopFloor();
  assert.deepEqual(useStore.getState().experience?.chapters, []);
  assert.deepEqual(useStore.getState().experience?.objects, []);
  s.undo();
  assert.deepEqual(useStore.getState().experience, plan.experience);
  assert.ok(
    !gallerySetupSchema.safeParse({
      ...plan,
      experience: { ...defaults, signature: 'a'.repeat(101) },
    }).success,
  );
});

test('color sampling ignores transparent pixels and groups cool and warm images into dedicated rooms', () => {
  const art = works(10),
    ids = Object.keys(art);
  const red = colorFamily(
    new Uint8ClampedArray([255, 0, 0, 255, 255, 255, 255, 255, 0, 0, 255, 0]),
  );
  const blue = colorFamily(new Uint8ClampedArray([0, 0, 240, 255]));
  assert.notEqual(red, blue);
  const palette = Object.fromEntries(ids.map((id, i) => [id, i % 2 ? red : blue]));
  const proposal = curateExhibition(art, ids, 'minimal', 'color', palette);
  assert.deepEqual(
    proposal.groups.map((g) => g.count),
    [5, 5],
  );
  assert.deepEqual(
    proposal.setup.placements.map((p) => palette[p.artworkId]),
    [red, red, red, red, red, blue, blue, blue, blue, blue],
  );
  assert.deepEqual(proposal, curateExhibition(art, ids, 'minimal', 'color', palette));
});

test('theme grouping uses metadata and checks whole frames after furnishing across turns in a nine-room plan', () => {
  const art = works(63),
    ids = Object.keys(art);
  ids.forEach((id, i) => {
    art[id].description = ['A quiet ocean', 'A garden in bloom', 'An urban bridge'][i % 3];
  });
  const proposal = curateExhibition(art, ids, 'salon', 'theme');
  assert.equal(proposal.groups.length, 9);
  assert.deepEqual(proposal.skipped, []);
  const setup = gallerySetupSchema.parse(proposal.setup);
  assert.ok(setup.experience!.objects.some((o) => o.kind === 'bench'));
  assert.ok(setup.experience!.chapters.some((c) => c.name === 'Waterline'));
  assert.ok(setup.experience!.chapters.some((c) => c.name === 'Living forms'));
  assert.equal(setup.tour?.length, ids.length);
  const nav = navigation(setup);
  const walls = Object.fromEntries(setup.walls.map((w) => [w.id, w]));
  assert.ok(!nav.disconnected);
  for (const p of setup.placements) {
    assert.ok(nav.fullView(p));
    assert.ok(!setup.placements.some((q) => q !== p && placementsOverlap(p, q, walls)));
  }
  art[ids[0]].physicalWidth = 25;
  const bare = curateExhibition(art, ids.slice(0, 8), 'modern', 'theme', {}, false);
  assert.equal(bare.setup.experience!.objects.length, 0);
  assert.deepEqual(
    bare.skipped.map((s) => s.id),
    [ids[0]],
  );
});
test('direct editing snaps, respects proportions, protects walking space and reanchors stops', () => {
  const art = works(6);
  const { setup } = curateExhibition(art, Object.keys(art), 'minimal', 'theme');
  const walls = Object.fromEntries(setup.walls.map((w) => [w.id, w]));
  const p = setup.placements[0],
    q = setup.placements[1];
  const aligned = alignPiece({ ...p, elevation: 1.55 }, setup.placements, walls, true);
  assert.equal(aligned.elevation, 1.52);
  assert.equal(
    alignPiece({ ...p, elevation: 1.55 }, setup.placements, walls, false).elevation,
    1.55,
  );
  const resized = resizePiece(p, 0.72, setup.placements, true);
  assert.equal(resized.width, 0.7);
  assert.ok(Math.abs(resized.height / resized.width - p.height / p.width) < 1e-6);
  const result = movePiece(setup, resized, walls);
  assert.ok(typeof result !== 'string');
  const changed = { ...setup, ...result };
  assert.ok(navigation(changed).stopView(changed.tour![0]));
  assert.equal(typeof movePiece(setup, { ...q, id: p.id }, walls), 'string');
  assert.equal(typeof movePiece(setup, { ...p, elevation: -1 }, walls), 'string');
  const item = setup.experience!.objects[0];
  assert.equal(alignItem(item, 1.27, 1.12, setup, true).x, 1.25);
  assert.equal(typeof moveItem(setup, { ...item, x: 0 }), 'string');
  assert.equal(
    typeof moveItem(setup, {
      ...item,
      x: setup.entrance!.x + setup.dimensions.width / 2,
      z: setup.entrance!.z + setup.dimensions.height / 2,
    }),
    'string',
  );
});
test('room light overrides and day cycles survive public snapshots and reject invalid settings', () => {
  const scene = addUpperFloor(defaultGallerySetup());
  const light = { x: 2, z: 3, floor: 1, brightness: 1.45, warmth: 0.4 };
  scene.lighting = { ...moods.neutral, sun: { ...daylight, period: 'night' }, rooms: [light] };
  assert.deepEqual(exhibitionScene(gallerySetupSchema.parse(scene)).lighting, scene.lighting);
  for (const patch of [
    { sun: { ...daylight, altitude: -5 } },
    { rooms: [{ ...light, x: 30 }] },
    { rooms: [{ ...light, floor: 2 }] },
    { rooms: [{ ...light, brightness: 9 }] },
  ]) {
    assert.ok(
      !gallerySetupSchema.safeParse({ ...scene, lighting: { ...scene.lighting, ...patch } })
        .success,
    );
  }
  const s = useStore.getState();
  s.restoreSetup(scene);
  s.removeTopFloor();
  assert.deepEqual(useStore.getState().lighting?.rooms, []);
  s.undo();
  assert.deepEqual(useStore.getState().lighting, scene.lighting);
});
test('cinematic leg eases to rest and takes the short rotation across the angle seam', () => {
  const start = { x: 0, z: 0, y: 1.6, pitch: 0, yaw: 3.1 },
    end = { ...start, x: 4, yaw: -3.1 };
  const leg = tourLeg(start, end, [end]);
  assert.equal(leg.sample(0).x, 0);
  assert.equal(leg.sample(leg.duration).x, 4);
  assert.ok(leg.sample(leg.duration * 0.1).x < 0.2);
  assert.ok(leg.sample(leg.duration * 0.9).x > 3.8);
  assert.ok(Math.abs(leg.sample(leg.duration * 0.5).yaw - Math.PI) < 1e-6);
});

test('generated lounge, reading room and sculpture layouts include adjustable lamps and keep views clear', () => {
  const art = works(10);
  for (const room of ['Lounge', 'Reading room', 'Sculpture hall'] as const) {
    const { setup } = curateExhibition(art, Object.keys(art), 'salon', 'theme', {}, room);
    const nav = navigation(setup);
    gallerySetupSchema.parse(setup);
    assert.equal(setup.experience!.objects.filter((o) => o.lamp).length, 2);
    assert.ok(setup.experience!.objects.some((o) => !o.lamp));
    assert.ok(setup.placements.every((p) => nav.fullView(p)));
  }
});
