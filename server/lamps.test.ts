import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultLamp,
  defaults,
  isLamp,
  MAX_LAMPS,
  objectKinds,
  type Furnishing,
  type ObjectKind,
} from '../src/lib/experience.ts';
import { defaultGallerySetup, migrateGallerySetup } from '../src/lib/gallery.ts';
import { exhibitionScene } from '../src/lib/publication.ts';
import { useStore } from '../src/store/store.ts';
import { addUpperFloor, buildingIssue } from '../src/utils/building.ts';
import { stairRect } from '../src/utils/floors.ts';
import { moveItem } from '../src/utils/directEditing.ts';
import {
  aimAt,
  aimHeight,
  footprint,
  furnitureBounds,
  rotationOf,
  suggestPosition,
} from '../src/utils/furnishing.ts';
import { navigation } from '../src/utils/navigation.ts';
import { gallerySetupSchema } from './galleries.ts';

function item(kind: ObjectKind, changes: Partial<Furnishing> = {}): Furnishing {
  return {
    kind,
    id: crypto.randomUUID(),
    floor: 0,
    x: 6,
    z: 4.5,
    rotated: false,
    ...(isLamp(kind) ? { lamp: defaultLamp(kind) } : {}),
    ...changes,
  };
}
const scene = (...objects: Furnishing[]) => ({
  ...defaultGallerySetup(),
  experience: { ...defaults, objects },
});
test('version 7 objects survive migration and all new kinds round-trip to public scenes', () => {
  const old = scene(item('bench'));
  assert.deepEqual(migrateGallerySetup({ ...old, schemaVersion: 7 }), old);
  for (const kind of objectKinds) {
    const piece = item(kind, {
      ...(kind === 'custom' ? { modelId: crypto.randomUUID() } : {}),
      rotated: true,
      finish: '#123456',
      flipped: true,
    });
    const plan = scene(piece);
    const parsed = gallerySetupSchema.parse(plan);
    assert.deepEqual(exhibitionScene(parsed).experience, plan.experience);
    const rect = footprint(piece);
    assert.ok(rect.width > 0 && rect.depth > 0);
    assert.equal(rotationOf(piece), Math.PI * 1.5);
  }
  const sofa = item('sofa', { scale: 1.2, rotated: true });
  assert.equal(footprint(sofa).depth, 2.06 * 1.2);
  assert.ok(buildingIssue(scene(sofa, item('plant', { z: 5.95 }))));
});
test('configuration and lamp count are validated on save', () => {
  const fixtures = Array.from({ length: MAX_LAMPS + 1 }, (_, n) =>
    item('pendant', { x: 4 + (n % 5), z: 2 + Math.floor(n / 5) }),
  );
  const valid = (...pieces: Furnishing[]) => gallerySetupSchema.safeParse(scene(...pieces)).success;
  assert.equal(valid(...fixtures.slice(0, MAX_LAMPS)), true);
  assert.equal(valid(...fixtures), false);
  const lamp = defaultLamp('uplight');
  for (const bad of [
    { power: -1 },
    { power: 21 },
    { range: 0 },
    { range: 11 },
    { color: 'bad' },
    { tilt: 81 },
    { beam: 0 },
    { yaw: 361 },
  ]) {
    assert.equal(valid(item('uplight', { lamp: { ...lamp, ...bad } })), false);
  }
  for (const bad of [
    item('sofa', { lamp }),
    item('track', { lamp: undefined }),
    item('ring', { scale: 1.1 }),
    item('plant', { scale: 4.01 }),
    item('custom'),
    item('lantern', { finish: '#ffee' }),
    item('column', { scale: 0.8 }),
  ])
    assert.equal(valid(bad), false);
});
test('overhead lighting leaves walking space clear and can share floor coordinates with seating', () => {
  const hanging = item('pendant'),
    sofa = item('sofa');
  const plan = scene(hanging);
  assert.deepEqual(furnitureBounds(plan, 0), []);
  assert.deepEqual(navigation(plan).plans[0].space, navigation(scene()).plans[0].space);
  assert.equal(buildingIssue(scene(hanging, sofa)), null);
  assert.equal(furnitureBounds(scene(hanging, sofa), 0).length, 1);
  assert.ok(buildingIssue(scene(item('lantern'), sofa)));
  for (const other of [item('ring'), item('column'), item('olive', { scale: 1.25 })]) {
    assert.match(buildingIssue(scene(other, hanging))!, /ceiling lights/);
    assert.match(buildingIssue(scene(hanging, other))!, /ceiling lights/);
  }
  const court = {
    ...plan,
    architecture: {
      curves: [],
      courtyards: [
        {
          floor: 0,
          id: crypto.randomUUID(),
          x: 5,
          z: 3.5,
          width: 2,
          depth: 2,
          finish: 'garden' as const,
        },
      ],
    },
  };
  assert.match(buildingIssue(court)!, /ceiling lights/);
  const point = suggestPosition(navigation(court).plans[0].space, court, hanging, []);
  assert.ok(point);
  assert.equal(typeof moveItem(court, { ...hanging, ...point }), 'object');
  const ground = item('tripod', { lamp: { ...defaultLamp('tripod'), color: '#879eae', power: 2 } });
  assert.equal(buildingIssue({ ...court, experience: { ...defaults, objects: [ground] } }), null);
  const result = moveItem(scene(ground), { ...ground, x: 4.5 });
  assert.ok(typeof result !== 'string');
  assert.deepEqual(result.experience.objects[0].lamp, ground.lamp);
});
test('stairs stay clear on both floors and removing a floor restores its lamps on undo', () => {
  const plan = addUpperFloor(defaultGallerySetup());
  const stair = stairRect(plan.upperFloors![0].stair);
  for (const floor of [0, 1]) {
    const light = item('linear', {
      x: stair.x + stair.width / 2,
      z: stair.z + stair.depth / 2,
      floor,
    });
    assert.match(
      buildingIssue({ ...plan, experience: { ...defaults, objects: [light] } })!,
      /ceiling lights/,
    );
  }
  const downstairs = item('track'),
    upstairs = item('track', { floor: 1 });
  plan.experience = { ...defaults, objects: [downstairs, upstairs] };
  assert.equal(buildingIssue(plan), null);
  const state = useStore.getState();
  state.restoreSetup(plan);
  state.removeTopFloor();
  assert.deepEqual(useStore.getState().experience?.objects, [downstairs]);
  state.undo();
  assert.deepEqual(useStore.getState().experience?.objects, [downstairs, upstairs]);
});

test('aiming uses the fixture pivot and compensates for its rotation', () => {
  const spot = item('track', { rotated: true }),
    up = item('uplight');
  const h = aimHeight(scene(spot), spot);
  assert.deepEqual(aimAt(spot, h, { x: spot.x + h, z: spot.z }), { yaw: 180, tilt: 45 });
  assert.deepEqual(aimAt(up, aimHeight(scene(up), up), { x: up.x, z: up.z - 1.26 }), {
    yaw: 0,
    tilt: 45,
  });
});
