import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultGallerySetup } from '../src/lib/gallery.ts';
import { defaults, fairWeather, type Furnishing } from '../src/lib/experience.ts';
import { exhibitionScene, worksInScene } from '../src/lib/publication.ts';
import { sunPosition, spatialMix, audioForRoom } from '../src/utils/atmosphere.ts';
import { detectWalls } from '../src/utils/tracePlan.ts';
import { moveItem } from '../src/utils/directEditing.ts';
import { navigation } from '../src/utils/navigation.ts';
import { gallerySetupSchema } from './galleries.ts';
test('the solar cycle transitions through dusk and returns to its starting point', () => {
  const air = { ...fairWeather, minutes: 1 };
  assert.equal(sunPosition(air, 0).day, 1);
  assert.ok(sunPosition(air, 15).glow > 0.999);
  assert.equal(sunPosition(air, 30).day, 0);
  assert.deepEqual(sunPosition(air, 0), sunPosition(air, 60));
});
test('sound follows orientation, distance, room boundary and floor', () => {
  assert.equal(spatialMix(3, 0, 0, 6).gain, 0.25);
  assert.equal(spatialMix(3, 0, 0, 6).pan, 1);
  assert.equal(spatialMix(3, 0, Math.PI, 6).pan, -1);
  assert.equal(spatialMix(3, 0, 0, 2).gain, 0);
  assert.equal(spatialMix(0, 0, 0, 2).pan, 0);
  const a = {
    music: 'piano' as const,
    ambience: 'rain' as const,
    x: 2,
    z: 3,
    volume: 0.7,
    floor: 0,
  };
  const room = { areas: [{ x: 0, z: 0, width: 4, depth: 4 }], label: { x: 2, z: 2 } };
  assert.equal(audioForRoom([a], 0, room), a);
  assert.equal(audioForRoom([a], 1, room), undefined);
  assert.equal(audioForRoom([{ ...a, x: 4 }], 0, room), undefined);
});
test('plan scan deduplicates thick lines and leaves the doorway open', () => {
  const ink = new Uint8Array(100 * 80).fill(255);
  for (let y = 19; y < 22; y++)
    for (let x = 0; x < 100; x++) if (x < 44 || x >= 55) ink[y * 100 + x] = 40;
  const lines = detectWalls({ ink, width: 100, height: 80 }, 10, 8, 90, 1);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].end.x, 4.4);
  assert.equal(lines[1].start.x, 5.5);
  assert.equal(lines[0].start.y, 2.05);
  assert.equal(detectWalls({ ink, width: 100, height: 80 }, 10, 8, 20, 1).length, 0);
});
test('hidden objects are absent from walking, visitor media and tours, and locks block movement', () => {
  const copy: Furnishing = {
    id: crypto.randomUUID(),
    kind: 'panel',
    locked: true,
    hidden: true,
    artworkId: crypto.randomUUID(),
    x: 6,
    z: 4.5,
    floor: 0,
    rotated: false,
    layer: 'Hidden',
  };
  const fireplace: Furnishing = {
    id: crypto.randomUUID(),
    kind: 'fireplace',
    x: 6,
    z: 2,
    floor: 0,
    rotated: false,
    layer: 'Room one',
    audio: { kind: 'fire', range: 6, volume: 0.8 },
  };
  const setup = {
    ...defaultGallerySetup(),
    experience: { ...defaults, objects: [copy, fireplace], atmosphere: fairWeather },
  };
  const scene = exhibitionScene({
    ...setup,
    tour: [{ placementId: copy.id, caption: '', seconds: 5 }],
  });
  assert.equal(scene.experience?.objects.length, 1);
  assert.equal(scene.experience?.objects[0].layer, undefined);
  assert.deepEqual(scene.experience?.objects[0].audio, fireplace.audio);
  assert.equal(scene.tour?.length, 0);
  assert.equal(worksInScene(setup).length, 0);
  assert.deepEqual(navigation(setup).space, navigation(scene).space);
  assert.match(String(moveItem(setup, { ...copy, x: 7 })), /Unlock/);
  assert.equal(gallerySetupSchema.safeParse(setup).success, true);
  for (const patch of [
    { minutes: 0 },
    { panorama: 'https://example.com' },
    { density: 3 },
    { fog: -1 },
    { rotation: 361 },
  ]) {
    assert.equal(
      gallerySetupSchema.safeParse({
        ...setup,
        experience: { ...setup.experience, atmosphere: { ...fairWeather, ...patch } },
      }).success,
      false,
    );
  }
});
