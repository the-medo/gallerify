import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultGallerySetup } from '../src/lib/gallery.ts';
import { exhibitionScene } from '../src/lib/publication.ts';
import type { Artwork, ArtworkPlacement } from '../src/lib/artwork.ts';
import { gallerySetupFrom, useStore } from '../src/store/store.ts';
import { alignPieces, arrangementIssue } from '../src/utils/arrange.ts';
import {
  outerSize,
  placementTransform,
  placementIssue,
  faceCoordinates,
} from '../src/utils/artworkGeometry.ts';
import { splitWall, mergeWalls } from '../src/utils/editWalls.ts';
import { navigation, anchorKey, clearLine } from '../src/utils/navigation.ts';
import { tourLeg } from '../src/utils/tour.ts';
import { canWalkAt } from '../src/utils/walking.ts';
import { planHanging } from '../src/utils/autoHang.ts';
import { gallerySetupSchema } from './galleries.ts';
import { createPresetLayout, galleryPresets } from '../src/presets/galleryPresets.ts';

const setup = defaultGallerySetup(),
  wall = setup.walls[0],
  walls = Object.fromEntries(setup.walls.map((w) => [w.id, w]));
const piece = (u: number, width: number): ArtworkPlacement => ({
  id: crypto.randomUUID(),
  artworkId: crypto.randomUUID(),
  wallId: wall.id,
  side: 1,
  u,
  elevation: 1.35,
  width,
  height: 0.45,
});
test('frame bounds, opposite face coordinates, and equal clear gaps agree', () => {
  const pieces = [
    piece(0.6, 0.4),
    {
      ...piece(2, 0.75),
      frame: { style: 'wood' as const, mount: 0.04, thickness: 0.03, depth: 0.02 },
    },
    piece(4, 0.9),
  ];
  const moved = alignPieces(pieces, wall, 1, walls, 'distribute');
  const gap = (i: number) =>
    moved[i].u - moved[i - 1].u - (outerSize(moved[i]).width + outerSize(moved[i - 1]).width) / 2;
  assert.ok(Math.abs(gap(1) - gap(2)) < 1e-8);
  assert.equal(arrangementIssue(moved, moved, walls), null);
  assert.equal(faceCoordinates({ ...moved[1], side: -1 }, wall, -1, walls)?.center, -moved[1].u);
  assert.match(placementIssue({ ...pieces[1], u: 0.4 }, walls)!, /extends/);
});
test('a split and reverse-direction merge preserve coordinates, face and doorway intervals', () => {
  const w = { ...wall, openings: [{ start: 0.4, end: 1.2 }] },
    p = piece(2.3, 0.3);
  const original = {
    ...setup,
    placements: [p],
    walls: setup.walls.map((old) => (old === wall ? w : old)),
  };
  const split = splitWall(original, w, 1.5, crypto.randomUUID()),
    rear = split.walls[1];
  assert.deepEqual(
    placementTransform(split.placements[0], rear, 12, 9),
    placementTransform(p, w, 12, 9),
  );
  const reversed = { ...rear, line: { start: rear.line.end, end: rear.line.start } };
  const onReverse = { ...split.placements[0], u: 1.5 - split.placements[0].u, side: -1 as const };
  const merged = mergeWalls(
    { ...original, walls: [split.walls[0], reversed], placements: [onReverse] },
    split.walls[0],
    reversed,
  );
  assert.deepEqual(merged.placements, [p]);
  assert.deepEqual(merged.walls[0].openings, w.openings);
  assert.throws(() => splitWall(original, w, 0.7, crypto.randomUUID()), /doorway/);
});
test('bulk edits travel as one history entry; transient state, saves and restoration stay independent', () => {
  const s = useStore.getState();
  s.restoreSetup(setup);
  const pieces = [piece(0.5, 0.3), piece(1.5, 0.4)];
  s.edit('Hang selection', { placements: pieces });
  s.setWindowWidth(800);
  s.setSelectedWall(wall.id);
  assert.equal(useStore.getState().past.length, 1);
  s.undo();
  assert.deepEqual(useStore.getState().placements, []);
  s.redo();
  assert.deepEqual(useStore.getState().placements, pieces);
  s.undo();
  s.setFloorTexture('2');
  assert.equal(useStore.getState().future.length, 0);
  s.restoreSetup(setup);
  assert.equal(useStore.getState().past.length, 0);
  assert.deepEqual(gallerySetupFrom(useStore.getState()).walls, setup.walls);
});
test('hanging is deterministic, leaves existing pieces intact and reports overflow without resizing', () => {
  const all: Artwork[] = Array.from({ length: 10 }, (_, i) => ({
    id: crypto.randomUUID(),
    title: 'Art ' + i,
    description: '',
    medium: '',
    year: null,
    physicalHeight: null,
    physicalWidth: i === 9 ? 25 : 0.7,
    pixelWidth: i % 2 ? 400 : 700,
    pixelHeight: 500,
    mediaVersion: crypto.randomUUID(),
    bytes: 100,
    createdAt: 0,
  }));
  const lib = Object.fromEntries(all.map((a) => [a.id, a])),
    pinned = { ...piece(2, 0.5), artworkId: all[0].id };
  const doc = {
    ...setup,
    placements: [pinned],
    walls: setup.walls.map((w, i) =>
      i === 0 ? { ...w, openings: [{ start: 0.5, end: 1.5 }] } : w,
    ),
  };
  const opts = {
    ids: all.map((a) => a.id),
    wallIds: setup.walls.filter((w) => w.line.start.y === 0 && w.line.end.y === 0).map((w) => w.id),
    gap: 0.15,
    elevation: 1.4,
    rearrange: false,
  };
  const plan = planHanging(doc, lib, opts);
  assert.deepEqual(plan, planHanging(doc, lib, opts));
  assert.equal(plan.placements[0], pinned);
  assert.equal(plan.placed.length + plan.skipped.length, 10);
  assert.ok(plan.placed.length > 1);
  assert.ok(plan.skipped.some((s) => s.id === all[9].id));
  assert.equal(
    arrangementIssue(
      plan.placed,
      plan.placements,
      Object.fromEntries(doc.walls.map((w) => [w.id, w])),
    ),
    null,
  );
});
test('a ray across a wall is blocked; tour legs pass through the opening and stop references need repair after moving', () => {
  const partition = {
    id: crypto.randomUUID(),
    line: { start: { x: 6, y: 0 }, end: { x: 6, y: 9 } },
    doors: false,
    textureId: '1',
  };
  const doc = { ...setup, walls: [partition], entrance: { x: -2, z: 0 } };
  const closed = navigation(doc);
  assert.equal(closed.reachable({ x: 1, z: 0 }), false);
  const nav = navigation({
    ...doc,
    walls: [{ ...partition, openings: [{ start: 1, end: 2.25 }] }],
  });
  const start = { x: -2, z: 0, y: 1.6, pitch: 0, yaw: 0 },
    end = { ...start, x: 2 };
  assert.equal(clearLine(start, end, nav.space), false);
  const path = nav.path(start, end);
  assert.ok(path && path.length > 1);
  const leg = tourLeg(start, end, path);
  for (let i = 0; i <= 100; i++)
    assert.ok(canWalkAt(leg.sample((leg.duration * i) / 100), nav.space));
  const p = piece(2, 0.6),
    scene = { ...setup, placements: [p] },
    stop = { placementId: p.id, anchor: anchorKey(scene, p), caption: '', seconds: 2 };
  assert.ok(navigation(scene).stopView(stop));
  assert.equal(navigation({ ...scene, placements: [{ ...p, u: 3 }] }).stopView(stop), null);
  assert.equal(navigation({ ...scene, placements: [] }).stopView(stop), null);
});
test('all presets validate and old published scenes have a usable entrance without new settings', () => {
  for (const preset of galleryPresets) {
    const dimensions = { width: preset.width, height: preset.height, stepSize: preset.stepSize };
    const doc = {
      ...setup,
      dimensions,
      generatorSettings: dimensions,
      walls: Object.values(createPresetLayout(preset).rooms).flatMap((r) => r.walls),
    };
    assert.equal(gallerySetupSchema.safeParse(doc).success, true, preset.name);
    assert.ok(navigation({ ...exhibitionScene(doc), schemaVersion: 2 }).valid, preset.name);
  }
});
