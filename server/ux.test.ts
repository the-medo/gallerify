import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultGallerySetup, migrateGallerySetup } from '../src/lib/gallery.ts';
import { exhibitionScene } from '../src/lib/publication.ts';
import { defaults, defaultLamp, type Furnishing } from '../src/lib/experience.ts';
import { schemes } from '../src/lib/interiors.ts';
import { moods } from '../src/lib/studio.ts';
import { floorRooms } from '../src/utils/floors.ts';
import { previewRoom, measureRoom } from '../src/utils/roomEditing.ts';
import { gallerySetupSchema } from './galleries.ts';
import { gallerySetupFrom, useStore } from '../src/store/store.ts';

function space() {
  const setup = defaultGallerySetup();
  const { width, height, stepSize } = setup.dimensions;
  const [source, , target] = floorRooms(width, height, setup.walls, stepSize);
  return { setup, source, target };
}
test('measure a room with an alcove by its occupied area', () => {
  const room = {
    label: { x: 1, z: 1 },
    areas: [
      { x: 0, z: 0, width: 4, depth: 2 },
      { x: 0, z: 2, width: 1, depth: 3 },
    ],
  };
  assert.deepEqual(measureRoom(room), { x: 0, z: 0, width: 4, depth: 5, area: 11 });
});
test('copy room settings preserves the destination chapter and other floors', () => {
  const { setup, source, target } = space();
  const p = { ...source.label, floor: 0 },
    q = { ...target.label, floor: 0 };
  const untouched = { ...schemes.Midnight, ...q, floor: 1 };
  setup.experience = {
    ...defaults,
    chapters: [{ ...q, name: 'Sea', description: 'Waves', quote: 'Mist' }],
    roomAudio: [{ ...p, music: 'piano', ambience: 'sea', volume: 0.5 }],
    interiors: [{ ...schemes['Clay atelier'], ...p }, { ...schemes.Midnight, ...q }, untouched],
  };
  setup.lighting = { ...moods.neutral, rooms: [{ ...p, warmth: 0.3, brightness: 1.6 }] };
  setup.roomFinishes = [{ ...source.label, textureId: '6' }];
  const before = structuredClone(setup);
  const draft = previewRoom(setup, 0, target, { source, furnish: false });
  assert.equal(typeof draft, 'object');
  if (typeof draft === 'string') throw Error(draft);
  assert.deepEqual(setup, before);
  assert.deepEqual(draft.scene.experience!.chapters, setup.experience.chapters);
  assert.deepEqual(draft.scene.experience!.interiors, [
    setup.experience.interiors![0],
    untouched,
    { ...schemes['Clay atelier'], ...q },
  ]);
  assert.deepEqual(draft.scene.experience!.roomAudio![1], {
    ...q,
    music: 'piano',
    ambience: 'sea',
    volume: 0.5,
  });
  assert.equal(draft.scene.lighting?.rooms?.[1].brightness, 1.6);
  assert.deepEqual(draft.scene.roomFinishes![1], { ...target.label, textureId: '6' });
});
test('a duplicate preserves relative positions, checks collisions and undoes as one edit', () => {
  const { setup, source, target } = space();
  const groupId = crypto.randomUUID();
  const bench: Furnishing = {
    id: crypto.randomUUID(),
    groupId,
    kind: 'bench',
    floor: 0,
    x: 1.5,
    z: 3,
    rotated: false,
  };
  const lamp: Furnishing = {
    ...bench,
    id: crypto.randomUUID(),
    kind: 'tripod',
    z: 5,
    lamp: defaultLamp('tripod'),
  };
  setup.experience = {
    ...defaults,
    objects: [bench, lamp],
    rugs: [
      {
        id: crypto.randomUUID(),
        x: 1.5,
        z: 3,
        floor: 0,
        width: 1.8,
        depth: 1,
        angle: 0,
        color: '#345066',
        thread: '#f3edc5',
        pattern: 'stripe',
      },
    ],
  };
  const draft = previewRoom(setup, 0, target, { source, furnish: true });
  if (typeof draft === 'string') throw Error(draft);
  const exp = draft.scene.experience!;
  assert.equal(exp.objects.length, 4);
  const [a, b] = exp.objects.slice(2);
  assert.equal(a.x, 10.5);
  assert.equal(b.z - a.z, 2);
  assert.notEqual(a.id, bench.id);
  assert.notEqual(a.groupId, groupId);
  assert.equal(a.groupId, b.groupId);
  assert.notEqual(exp.rugs![0].id, exp.rugs![1].id);
  assert.equal(gallerySetupSchema.safeParse(draft.scene).success, true);
  assert.equal(typeof previewRoom(draft.scene, 0, target, { source, furnish: true }), 'string');
  useStore.getState().restoreSetup(setup);
  useStore.getState().edit('Duplicate furnishings', draft.changes);
  assert.equal(useStore.getState().past.length, 1);
  useStore.getState().undo();
  assert.deepEqual(gallerySetupFrom(useStore.getState()).experience, setup.experience);
});
test('custom object names are bounded, survive saving and stay out of public scenes', () => {
  const { setup } = space();
  const item: Furnishing = {
    id: crypto.randomUUID(),
    kind: 'bench',
    floor: 0,
    x: 1.5,
    z: 3,
    rotated: false,
    name: 'West bench',
  };
  setup.experience = { ...defaults, objects: [item] };
  const saved = gallerySetupSchema.parse(setup);
  assert.equal(saved.experience!.objects[0].name, item.name);
  assert.equal(exhibitionScene(saved).experience!.objects[0].name, undefined);
  assert.equal(migrateGallerySetup({ ...setup, schemaVersion: 11 }).schemaVersion, 12);
  for (const name of ['  ', 'x'.repeat(65)]) {
    assert.equal(
      gallerySetupSchema.safeParse({
        ...setup,
        experience: { ...defaults, objects: [{ ...item, name }] },
      }).success,
      false,
    );
  }
});
