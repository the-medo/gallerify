import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultGallerySetup, type GallerySetup } from '../src/lib/gallery.ts';
import { defaults, fairWeather, type Furnishing } from '../src/lib/experience.ts';
import type { DisplayArtwork } from '../src/lib/artwork.ts';
import { perimeter } from '../src/utils/floors.ts';
import { galleryHealth, mediaChecks } from '../src/utils/galleryHealth.ts';
import { copyForDrag, decorate, draggedAction, applyFrame } from '../src/utils/decorating.ts';
import { mergeWalls, splitWall, wallAttachments } from '../src/utils/editWalls.ts';
import { anchorKey, navigation } from '../src/utils/navigation.ts';
import { gallerySetupSchema } from './galleries.ts';
import { placementIssue } from '../src/utils/artworkGeometry.ts';

function room() {
  const walls = perimeter(12, 9);
  const piece = {
    id: crypto.randomUUID(),
    artworkId: crypto.randomUUID(),
    wallId: walls[0].id,
    side: 1 as const,
    u: 6,
    elevation: 1.55,
    width: 1,
    height: 0.75,
  };
  const item: Furnishing = {
    kind: 'bench',
    floor: 0,
    x: 3,
    z: 4,
    angle: 73,
    rotated: false,
    flipped: true,
    finish: '#654123',
    id: crypto.randomUUID(),
  };
  const scene: GallerySetup = {
    ...defaultGallerySetup(),
    walls,
    placements: [piece],
    experience: { ...defaults, objects: [item] },
  };
  scene.tour = [
    { placementId: piece.id, seconds: 4, caption: 'First', anchor: anchorKey(scene, piece) },
  ];
  const art: DisplayArtwork = {
    id: piece.artworkId,
    title: 'Hills',
    medium: 'Ink',
    description: '',
    year: null,
    pixelWidth: 400,
    pixelHeight: 300,
    physicalWidth: null,
    physicalHeight: null,
    mediaVersion: crypto.randomUUID(),
  };
  return {
    scene,
    piece,
    item,
    library: { [art.id]: art },
    map: Object.fromEntries(walls.map((w) => [w.id, w])),
  };
}
test('wall moves, length changes, reversals and height changes retain stacks and tour links', () => {
  const { scene, piece } = room();
  scene.placements.push({ ...piece, id: crypto.randomUUID(), stackOrder: 1 });
  const wall = {
    ...scene.walls[0],
    line: { start: { x: 10, y: 1 }, end: { x: 0, y: 1 } },
    height: 1.75,
  };
  const next = { ...scene, walls: [wall, ...scene.walls.slice(1)] };
  const result = wallAttachments(scene, next, 0);
  assert.equal(result.placements.length, 2);
  assert.equal(result.smaller.length, 0);
  for (const p of result.placements) {
    assert.equal(p.u, 5);
    assert.equal(p.side, -1);
    assert.ok(p.elevation < 1.34);
    assert.equal(p.width, piece.width);
  }
  assert.equal(result.placements[1].stackOrder, 1);
  assert.equal(result.tour![0].anchor, anchorKey(next, result.placements[0]));
  assert.ok(navigation({ ...next, placements: result.placements }).stopView(result.tour![0]));
});
test('shrinking a wall proposes a proportional fit, while removed support is reported separately', () => {
  const { scene, piece } = room();
  const wall = { ...scene.walls[0], line: { start: { x: 3, y: 0 }, end: { x: 3.75, y: 0 } } };
  const changed = wallAttachments(scene, { ...scene, walls: [wall, ...scene.walls.slice(1)] }, 0);
  assert.equal(changed.smaller.length, 1);
  assert.equal(changed.displaced.length, 0);
  assert.ok(
    Math.abs(changed.smaller[0].height / changed.smaller[0].width - piece.height / piece.width) <
      1e-10,
  );
  assert.equal(placementIssue(changed.smaller[0], { [wall.id]: wall }), null);
  const removed = wallAttachments(scene, { ...scene, walls: scene.walls.slice(1) }, 0);
  assert.deepEqual(removed.displaced, [piece]);
  assert.equal(scene.placements[0].width, 1);
});
test('split and merge preserve physical coordinates without a second rescale', () => {
  const { scene, piece } = room();
  const split = { ...scene, ...splitWall(scene, scene.walls[0], 4, crypto.randomUUID()) };
  const moved = wallAttachments(scene, split, 0, true);
  assert.equal(moved.placements[0].u, 2);
  const next = { ...split, ...moved };
  const merged = { ...next, ...mergeWalls(next, next.walls[0], next.walls[1]) };
  assert.deepEqual(wallAttachments(next, merged, 0, true).placements, [piece]);
});
test('repeating an artwork copy preserves spacing, frame style and the original stop', () => {
  const { scene, piece, map } = room();
  const frame = { style: 'gold' as const, mount: 0.015, thickness: 0.03, depth: 0.02 };
  const framed = applyFrame(scene, map, [piece], frame);
  assert.ok(typeof framed !== 'string');
  const start = { ...scene, ...framed };
  const action = { type: 'art' as const, copy: true, right: 1.5, up: 0, scale: 1 };
  const first = decorate(start, map, piece.id, action);
  assert.ok(typeof first !== 'string');
  const again = draggedAction(start, first.change, map, piece.id, first.id)!;
  assert.deepEqual(again, action);
  const next = { ...start, ...first.change };
  const second = decorate(next, map, first.id, again);
  assert.ok(typeof second !== 'string');
  const saved = gallerySetupSchema.parse({ ...next, ...second.change });
  assert.equal(saved.tour!.length, 1);
  assert.deepEqual(
    saved.placements.map((p) => p.u),
    [6, 7.5, 9],
  );
  assert.deepEqual(saved.placements[2].frame, frame);
  assert.equal(new Set(saved.placements.map((p) => p.id)).size, 3);
  assert.equal(typeof decorate(saved, map, piece.id, { ...action, right: 22 }), 'string');
});
test('group copies keep their offsets, respect locks and swap models without shifting or rotating', () => {
  const { scene, item, map } = room();
  item.groupId = crypto.randomUUID();
  const other = { ...item, id: crypto.randomUUID(), x: 6 };
  scene.experience!.objects.push(other);
  const result = decorate(scene, map, item.id, { type: 'item', copy: true, x: 0, z: 2 });
  assert.ok(typeof result !== 'string');
  const saved = gallerySetupSchema.parse({ ...scene, ...result.change });
  const objects = saved.experience!.objects;
  assert.equal(objects.length, 4);
  assert.notEqual(objects[2].groupId, item.groupId);
  assert.equal(objects[2].groupId, objects[3].groupId);
  assert.equal(objects[3].x - objects[2].x, 3);
  const swapped = decorate(scene, map, item.id, { type: 'replace', kind: 'chair' });
  assert.ok(typeof swapped !== 'string' && 'experience' in swapped.change);
  assert.deepEqual(swapped.change.experience.objects, [{ ...item, kind: 'chair' }, other]);
  other.locked = true;
  assert.equal(typeof copyForDrag(scene, item.id), 'string');
  assert.equal(typeof decorate(scene, map, item.id, { type: 'replace', kind: 'sofa' }), 'string');
});
test('health separates inaccessible works, obstructed centered views, intentional overlaps and stale stops', () => {
  const { scene, library, piece, item } = room();
  assert.deepEqual(galleryHealth(scene, library), []);
  Object.assign(item, { x: 6, z: 1.4, angle: 0 });
  assert.ok(galleryHealth(scene, library).some((i) => i.category === 'View' && i.id === piece.id));
  scene.placements.push(
    { ...piece, id: crypto.randomUUID(), side: -1 },
    { ...piece, id: crypto.randomUUID() },
  );
  scene.tour!.push({ placementId: crypto.randomUUID(), seconds: 4, caption: '' });
  const issues = galleryHealth(scene, library);
  assert.equal(issues.filter((i) => i.category === 'Overlap').length, 1);
  assert.ok(issues.some((i) => i.category === 'Access' && i.id === scene.placements[1].id));
  assert.ok(issues.some((i) => i.category === 'Tour' && i.stop === 1));
});
test('media scans deduplicate the artwork variants and link missing models, panoramas and displays', () => {
  const { scene, library, piece, item } = room();
  scene.experience!.atmosphere = { ...fairWeather, panorama: piece.artworkId };
  item.kind = 'custom';
  item.modelId = crypto.randomUUID();
  item.hidden = true;
  const checks = mediaChecks(scene, library);
  assert.equal(checks.length, 4);
  const issues = galleryHealth(scene, library, checks).filter((i) => i.category === 'Media');
  assert.deepEqual(
    issues.map((i) => i.target),
    ['piece', 'layers', 'panorama'],
  );
  assert.ok(galleryHealth(scene, {}).some((i) => i.detail.includes('missing')));
});
