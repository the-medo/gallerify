import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultGallerySetup, migrateGallerySetup, type GallerySetup } from '../src/lib/gallery.ts';
import { defaultLamp, defaults } from '../src/lib/experience.ts';
import { schemes, type Rug } from '../src/lib/interiors.ts';
import { exhibitionScene } from '../src/lib/publication.ts';
import { type Rooflight } from '../src/utils/architecture.ts';
import { buildingIssue, addUpperFloor } from '../src/utils/building.ts';
import { ceilingPanels, floorRooms, stairRect } from '../src/utils/floors.ts';
import { finishRuns, styleInRoom } from '../src/utils/interiors.ts';
import { navigation } from '../src/utils/navigation.ts';
import { gallerySetupFrom, useStore } from '../src/store/store.ts';
import { gallerySetupSchema } from './galleries.ts';
const rug = (patch: Partial<Rug> = {}): Rug => ({
  id: crypto.randomUUID(),
  floor: 0,
  x: 6,
  z: 4.5,
  width: 2,
  depth: 2.6,
  angle: 15,
  pattern: 'medallion',
  color: '#833524',
  thread: '#e8cc92',
  ...patch,
});
const roof = (patch: Partial<Rooflight> = {}): Rooflight => ({
  id: crypto.randomUUID(),
  floor: 0,
  x: 4,
  z: 1,
  width: 3,
  depth: 3,
  frame: '#7f6d5f',
  bays: 4,
  style: 'vault',
  ...patch,
});
const setup = (rooflights: Rooflight[] = [], rugs: Rug[] = []): GallerySetup => ({
  ...defaultGallerySetup(),
  experience: { ...defaults, rugs },
  architecture: { curves: [], courtyards: [], rooflights },
});
test('roof glazing cuts the ceiling only, and respects headroom, stairs, lamps and adjacent openings', () => {
  const scene = setup([roof(), roof({ x: 4, z: 5, style: 'grid' })]);
  assert.equal(buildingIssue(scene), null);
  assert.equal(
    ceilingPanels(scene, 0).reduce((a, r) => a + r.width * r.depth, 0),
    90,
  );
  assert.deepEqual(navigation(scene).space, navigation(defaultGallerySetup()).space);
  assert.throws(() => addUpperFloor(scene), /rooflights/);
  scene.architecture!.courtyards = [
    { id: crypto.randomUUID(), x: 4.5, z: 2, width: 1, depth: 1, floor: 0, finish: 'garden' },
  ];
  assert.match(buildingIssue(scene)!, /openings/);
  scene.architecture!.courtyards = [];
  const basic = { id: crypto.randomUUID(), rotated: false, floor: 0, x: 6, z: 2 };
  scene.experience!.objects = [{ ...basic, kind: 'bench' }];
  assert.equal(buildingIssue(scene), null);
  scene.experience!.objects = [{ ...basic, kind: 'column' }];
  assert.match(buildingIssue(scene)!, /rooflight/);
  scene.experience!.objects = [{ ...basic, kind: 'ring', lamp: defaultLamp('ring') }];
  assert.match(buildingIssue(scene)!, /rooflights/);
  const upper = addUpperFloor(defaultGallerySetup());
  const stair = stairRect(upper.upperFloors![0].stair);
  upper.architecture = { curves: [], courtyards: [], rooflights: [roof({ ...stair, floor: 1 })] };
  assert.ok(buildingIssue(upper));
});
test('rug rotation is checked against other rugs, walls and courtyards without changing walking paths', () => {
  const plan = setup([], [rug({ width: 3.8, depth: 1, angle: 45 }), rug({ x: 1.55, width: 1.3 })]);
  plan.experience!.objects = [
    { id: crypto.randomUUID(), kind: 'bench', x: 6, z: 4.5, floor: 0, rotated: false },
  ];
  assert.equal(buildingIssue(plan), null);
  assert.deepEqual(
    navigation(plan).space,
    navigation({ ...plan, experience: { ...plan.experience!, rugs: [] } }).space,
  );
  const a = rug({ width: 3, depth: 0.65, angle: 45 });
  const b = rug({ ...a, id: crypto.randomUUID(), x: 7, z: 5.5 });
  assert.equal(buildingIssue(setup([], [a, b])), null);
  assert.match(buildingIssue(setup([], [a, { ...b, x: 6, z: 4.8 }]))!, /other rugs/);
  const near = setup([], [rug({ x: 3, z: 2 })]);
  assert.match(buildingIssue(near)!, /walls/);
  plan.architecture!.courtyards = [
    { id: crypto.randomUUID(), x: 5, z: 4, width: 1, depth: 1, floor: 0, finish: 'garden' },
  ];
  assert.match(buildingIssue(plan)!, /courtyards/);
});
test('room runs split long wall faces, stop at windows and doors, and preserve manual accent walls', () => {
  const wall = {
    id: 'rear',
    line: { start: { x: 0, y: 0 }, end: { x: 12, y: 0 } },
    doors: false,
    textureId: '1',
    windows: [{ start: 1, end: 3, sill: 0.6, top: 2 }],
    openings: [{ start: 7, end: 9 }],
  };
  const divider = {
    id: 'partition',
    line: { start: { x: 6, y: 0 }, end: { x: 6, y: 9 } },
    doors: false,
    textureId: '1',
    front: { color: '#ff0000' },
  };
  const rooms = floorRooms(12, 9, [wall, divider], 3);
  assert.equal(rooms.length, 2);
  const styles = rooms.map((r, i) => ({
    ...schemes[i ? 'Midnight' : 'Sage salon'],
    floor: 0,
    ...r.label,
  }));
  const runs = finishRuns({ rear: wall, partition: divider }, rooms, styles);
  const horizontal = runs.filter((r) => !r.vertical);
  assert.ok(horizontal.some((r) => r.x === 2 && r.top === 0.6));
  assert.ok(horizontal.some((r) => r.x === 2 && r.bottom === 2));
  assert.ok(horizontal.every((r) => Math.abs(r.x - 8) >= r.length / 2 + 1));
  assert.ok(horizontal.every((r) => (r.x < 6 ? r.style === styles[0] : r.style === styles[1])));
  assert.ok(runs.some((r) => r.vertical && r.side === -1 && !r.paint));
  assert.ok(runs.some((r) => r.vertical && r.side === 1 && r.paint));
  assert.equal(styleInRoom(styles, 1, rooms[0]), undefined);
  assert.equal(styleInRoom(styles, 0, rooms[1]), styles[1]);
});
test('new finish data round trips and older galleries keep their existing surfaces', () => {
  const plan = setup([roof()], [rug()]);
  plan.experience!.interiors = [{ ...schemes.Midnight, x: 6, z: 4.5, floor: 0 }];
  assert.deepEqual(exhibitionScene(gallerySetupSchema.parse(plan)), exhibitionScene(plan));
  assert.deepEqual(
    migrateGallerySetup({ ...defaultGallerySetup(), schemaVersion: 9 }),
    defaultGallerySetup(),
  );
  for (const invalid of [
    roof({ width: 0 }),
    roof({ floor: 1 }),
    roof({ bays: 0 }),
    roof({ bays: 13 }),
    roof({ frame: 'invalid' }),
    roof({ x: 2 }),
    roof({ x: 0 }),
  ])
    assert.equal(gallerySetupSchema.safeParse(setup([invalid])).success, false);
  const r = rug();
  for (const arr of [
    [r, { ...r, x: 1 }],
    [rug({ width: 0 })],
    [rug({ angle: 420 })],
    [rug({ floor: 2 })],
  ])
    assert.equal(gallerySetupSchema.safeParse(setup([], arr)).success, false);
});
test('floor removal and undo restore room styles, rugs and glazing together', () => {
  const plan = addUpperFloor(defaultGallerySetup());
  plan.architecture = { curves: [], courtyards: [], rooflights: [roof({ floor: 1, x: 8, z: 4 })] };
  plan.experience = {
    ...defaults,
    rugs: [rug(), rug({ floor: 1 })],
    interiors: [{ ...schemes.Midnight, x: 6, z: 4.5, floor: 1 }],
  };
  assert.equal(buildingIssue(plan), null);
  const store = useStore.getState();
  store.restoreSetup(plan);
  store.removeTopFloor();
  const after = gallerySetupFrom(useStore.getState());
  assert.equal(after.architecture, undefined);
  assert.equal(after.experience?.rugs?.length, 1);
  assert.equal(after.experience?.interiors?.length, 0);
  store.undo();
  const restored = gallerySetupFrom(useStore.getState());
  assert.deepEqual(restored.experience, plan.experience);
  assert.deepEqual(restored.architecture, plan.architecture);
});
test('a direct material change overrides room paint or flooring without losing the paneling', () => {
  const plan = setup();
  const rooms = floorRooms(12, 9, plan.walls, 3);
  plan.experience!.interiors = rooms.map((r) => ({ ...schemes.Midnight, ...r.label, floor: 0 }));
  const store = useStore.getState();
  store.restoreSetup(plan);
  store.setRoomTexture(rooms[0], '3');
  const s = useStore.getState();
  assert.equal(s.roomFinishes?.[0].textureId, '3');
  assert.equal(s.experience?.interiors?.[0].paving, 'original');
  assert.equal(s.experience?.interiors?.[0].trim, 'panels');
  assert.equal(s.experience?.interiors?.[1].paving, 'checker');
  store.setSelectedWall(plan.walls[0].id);
  store.setWallTexture('2');
  const saved = gallerySetupFrom(useStore.getState());
  assert.deepEqual(saved.walls[0].front, { textureId: '2' });
  assert.deepEqual(saved.walls[0].back, { textureId: '2' });
  gallerySetupSchema.parse(saved);
  store.undo();
  store.undo();
  assert.deepEqual(useStore.getState().experience, plan.experience);
});
