import test from 'node:test';
import assert from 'node:assert/strict';
import type { ArtworkPlacement } from '../src/lib/artwork.ts';
import { defaults, type Furnishing } from '../src/lib/experience.ts';
import { defaultGallerySetup, type GallerySetup } from '../src/lib/gallery.ts';
import { artworkDrag, atGrab, fitFrame, furnitureDrag } from '../src/utils/dragPlacement.ts';
import {
  frameLifts,
  placementIssue,
  placementsOverlap,
  solidFace,
} from '../src/utils/artworkGeometry.ts';
import { moveItem, movePiece } from '../src/utils/directEditing.ts';
import { perimeter } from '../src/utils/floors.ts';
import { anchorKey, navigation } from '../src/utils/navigation.ts';
import { gallerySetupSchema } from './galleries.ts';

function room() {
  const walls = perimeter(12, 9);
  const piece = (u: number): ArtworkPlacement => ({
    id: crypto.randomUUID(),
    artworkId: crypto.randomUUID(),
    side: 1,
    u,
    wallId: walls[0].id,
    elevation: 1.35,
    width: 1,
    height: 0.7,
  });
  const p = piece(4),
    q = piece(7);
  const setup: GallerySetup = {
    ...defaultGallerySetup(),
    walls,
    placements: [p, q],
    tour: [{ placementId: p.id, seconds: 4, caption: 'First' }],
  };
  return { setup, p, q, map: Object.fromEntries(walls.map((w) => [w.id, w])) };
}
test('manual drag lets frames overlap, keeps the moved one on top, and updates its tour stop', () => {
  const { setup, p, q, map } = room();
  q.frame = { style: 'wood', mount: 0.035, thickness: 0.02, depth: 0.04 };
  const trial = { ...p, u: q.u };
  assert.equal(typeof movePiece(setup, trial, map), 'string');
  const drag = artworkDrag(setup, p, map);
  const result = drag.move(trial, true);
  assert.ok(typeof result !== 'string');
  assert.equal(result.piece.u, q.u);
  assert.ok(result.lift > q.frame.depth);
  const saved = gallerySetupSchema.parse({ ...setup, ...result.change });
  assert.deepEqual(
    saved.placements.map((p) => p.id),
    [p.id, q.id],
  );
  assert.equal(saved.placements[0].stackOrder, 1);
  const next = artworkDrag(saved, saved.placements[1], map).move({ ...q, elevation: 1.4 }, false);
  assert.ok(typeof next !== 'string');
  assert.equal(next.change.placements[1].stackOrder, 2);
  assert.ok(frameLifts(next.change.placements, map).has(q.id));
  assert.equal(saved.tour![0].anchor, anchorKey(saved, trial));
  assert.ok(navigation(saved).stopView(saved.tour![0]));
  assert.equal(frameLifts(saved.placements, map).get(p.id), result.lift);
  assert.ok(frameLifts(saved.placements, map, q.id).has(q.id));
  const away = drag.move({ ...p, u: 5.123 }, false);
  assert.ok(typeof away !== 'string' && away.lift === 0 && away.piece.u === 5.123);
  assert.equal(setup.placements[0].u, 4);
});
test('a grab stays in frame coordinates on a reversed seam, back face and inside corner', () => {
  const { setup, p, map } = room();
  const grab = { right: 0.24, up: -0.12 };
  const hit = { wallId: setup.walls[1].id, u: 2.24, side: 1 as const, elevation: 1.23 };
  const right = atGrab(p, hit, grab);
  const result = artworkDrag(setup, p, map).move(right, false);
  assert.ok(typeof result !== 'string');
  assert.equal(result.piece.elevation, 1.35);
  assert.equal(result.piece.u, 2);
  assert.equal(result.piece.wallId, hit.wallId);
  const reversed = atGrab(p, { ...hit, u: 6.76, side: -1 }, grab);
  assert.equal(reversed.u, 7);
  assert.equal(reversed.elevation, p.elevation);
  const corner = fitFrame({ ...right, u: 0 }, map)!;
  assert.ok(corner.u > 0.62 && corner.u < 0.65);
  assert.equal(placementIssue(corner, map), null);
  assert.ok(!solidFace(setup.walls[1], { x: 0, y: 0, z: 1 }));
});
test('fit uses real frame edges, doorway jambs and windows without hanging on glass', () => {
  const { p, map } = room();
  const wall = map[p.wallId];
  wall.openings = [{ start: 4, end: 5 }];
  const jamb = fitFrame({ ...p, u: 3.98 }, map)!;
  assert.ok(jamb.u > 3.45 && jamb.u < 3.46);
  wall.windows = [{ start: 7, end: 9, sill: 1.15, top: 2.1 }];
  const under = fitFrame({ ...p, u: 8, elevation: 1.1 }, map)!;
  assert.ok(under.elevation < 0.76 && under.elevation > 0.75 && under.u === 8);
  assert.equal(placementIssue(under, map), null);
  const top = fitFrame({ ...p, u: 2, elevation: 4 }, map)!;
  assert.equal(placementIssue(top, map), null);
  assert.ok(top.elevation > 1.85);
  wall.glass = true;
  assert.equal(fitFrame(p, map), undefined);
});
test('resize stops at the last supported size, preserving aspect ratio even over a second work', () => {
  const { setup, p, q, map } = room();
  q.u = 5.1;
  const result = artworkDrag(setup, p, map).resize(8, false);
  assert.ok(typeof result !== 'string');
  assert.ok(result.piece.width > 2.43 && result.piece.width < 2.46);
  assert.equal(result.piece.height / result.piece.width, p.height / p.width);
  assert.ok(placementsOverlap(result.piece, q, map));
  assert.equal(placementIssue(result.piece, map), null);
});
test('a group slides along a second bench and can land close to it or a wall in a single move', () => {
  const { setup, map } = room();
  const bench = (x: number, z: number, groupId?: string): Furnishing => ({
    id: crypto.randomUUID(),
    kind: 'bench',
    x,
    z,
    rotated: false,
    floor: 0,
    groupId,
  });
  const groupId = crypto.randomUUID(),
    first = bench(3, 4, groupId),
    second = bench(3, 5, groupId),
    obstacle = bench(7, 5);
  setup.experience = { ...defaults, objects: [first, second, obstacle] };
  const editor = furnitureDrag(setup, first, map);
  const preview = editor.move(7, 4.1, false);
  assert.ok(preview.z > 3.38 && preview.z < 3.39);
  assert.equal(preview.x, 7);
  const applied = editor.finish(preview, []);
  assert.ok(typeof applied !== 'string');
  const pieces = applied.change.experience.objects;
  assert.ok(Math.abs(pieces[1].z - pieces[0].z - 1) < 1e-6);
  assert.equal(pieces[1].x, pieces[0].x);
  assert.deepEqual(pieces[2], obstacle);
  gallerySetupSchema.parse({ ...setup, ...applied.change });
  const atWall = editor.move(12, 6, false);
  assert.ok(atWall.x > 10.9 && atWall.x < 11);
  assert.equal(typeof editor.finish(atWall, []), 'object');
  const corner = editor.move(12, 9, false);
  assert.ok(corner.x > 10.9 && corner.z > 7.5 && corner.z < 7.6);
  assert.equal(typeof editor.finish(corner, []), 'object');
  second.locked = true;
  assert.equal(typeof moveItem(setup, preview), 'string');
});
test('a quick furniture drop over the entrance keeps a nearby reachable position', () => {
  const { setup, map } = room();
  const piece: Furnishing = {
    id: crypto.randomUUID(),
    x: 3,
    z: 3,
    kind: 'bench',
    rotated: false,
    floor: 0,
  };
  setup.experience = { ...defaults, objects: [piece] };
  setup.entrance = { x: 1, z: 1 };
  const editor = furnitureDrag(setup, piece, map);
  const target = editor.move(7, 5.5, false);
  assert.equal(typeof moveItem(setup, target), 'string');
  const result = editor.finish(target, []);
  assert.ok(typeof result !== 'string' && result.reason);
  assert.ok(Math.hypot(result.piece.x - target.x, result.piece.z - target.z) < 1.6);
  assert.ok(navigation({ ...setup, ...result.change }).connected[0]);
});
