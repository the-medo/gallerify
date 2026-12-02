import test from 'node:test';
import assert from 'node:assert/strict';
import { gallerySetupSchema } from './galleries.ts';
import { defaultGallerySetup, migrateGallerySetup } from '../src/lib/gallery.ts';
import { exhibitionScene } from '../src/lib/publication.ts';
import { addUpperFloor, buildingIssue } from '../src/utils/building.ts';
import {
  floorsOf,
  floorElevations,
  floorRooms,
  inRoom,
  roomMaterial,
  stairRect,
  subtractRect,
} from '../src/utils/floors.ts';
import { navigation } from '../src/utils/navigation.ts';
import { useStore, gallerySetupFrom } from '../src/store/store.ts';
import { EYE_HEIGHT } from '../src/utils/walking.ts';
import { planHanging } from '../src/utils/autoHang.ts';
import { placementIssue, placementsOverlap } from '../src/utils/artworkGeometry.ts';
import type { Artwork } from '../src/lib/artwork.ts';
import type { TWall } from '../src/utils/types.ts';

test('walk up and down three consecutive flights and route a tour across all floors', () => {
  let setup = defaultGallerySetup();
  for (let i = 0; i < 3; i++) setup = addUpperFloor(setup);
  assert.equal(gallerySetupSchema.safeParse(setup).success, true);
  const scene = exhibitionScene(setup),
    nav = navigation(scene),
    heights = floorElevations(floorsOf(scene));
  assert.deepEqual(nav.connected, [true, true, true, true]);
  const step = 0.025;
  for (const [i, flight] of nav.flights.entries()) {
    const across = flight.axis === 'x' ? 'z' : 'x';
    for (const up of [true, false]) {
      const landing = up ? flight.bottom : flight.top;
      let p = { ...landing, y: EYE_HEIGHT + heights[up ? i : i + 1] };
      for (let j = 0; j < 184; j++) {
        const next = nav.move(p, { [flight.axis]: up ? step : -step, [across]: 0 } as {
          x: number;
          z: number;
        });
        assert.ok(Math.abs(next.y - p.y) < 0.06);
        p = next;
      }
      assert.equal(nav.levelAt(p), up ? i + 1 : i);
      assert.ok(Math.abs(p.y - (EYE_HEIGHT + heights[up ? i + 1 : i])) < 1e-8);
      assert.ok(Math.abs(p[flight.axis] - (up ? flight.top : flight.bottom)[flight.axis]) < 1e-7);
    }
  }
  const route = nav.path(
    { ...nav.entrance, y: EYE_HEIGHT },
    { ...nav.flights[2].top, y: EYE_HEIGHT + heights[3] },
  );
  assert.ok(route);
  for (const [i, f] of nav.flights.entries())
    assert.ok(
      route.some((p) => p.x === f.end.x && p.z === f.end.z && p.y === EYE_HEIGHT + heights[i + 1]),
    );
  const invalid = structuredClone(setup);
  invalid.upperFloors![0].stair.x = 30;
  assert.ok(buildingIssue(invalid));
  assert.equal(gallerySetupSchema.safeParse(invalid).success, false);
  const duplicate = structuredClone(setup);
  duplicate.upperFloors![0].walls[0].id = duplicate.walls[0].id;
  assert.equal(gallerySetupSchema.safeParse(duplicate).success, false);
});
test('room finishes follow an L-shaped boundary through a doorway, and leave the stairwell open', () => {
  const wall = (x: number, y: number, ex: number, ey: number): TWall => ({
    id: crypto.randomUUID(),
    line: { start: { x, y }, end: { x: ex, y: ey } },
    textureId: '1',
    doors: false,
  });
  const walls = [wall(0, 3, 4, 3), { ...wall(4, 0, 4, 3), openings: [{ start: 0.75, end: 1.75 }] }];
  const rooms = floorRooms(8, 8, walls, 2);
  assert.equal(rooms.length, 2);
  const lShape = rooms.find((r) => inRoom(r, { x: 6, z: 2 }))!;
  assert.ok(inRoom(lShape, { x: 1, z: 5 }));
  assert.ok(!inRoom(lShape, { x: 1, z: 1 }));
  const plan = { walls, floorTextureId: '1', roomFinishes: [{ ...lShape.label, textureId: '7' }] };
  assert.deepEqual(
    rooms.map((r) => roomMaterial(plan, r)),
    ['1', '7'],
  );
  const hole = stairRect({ x: 2, z: 2, axis: 'z' });
  const area = rooms
    .flatMap((r) => r.areas.flatMap((a) => subtractRect(a, hole)))
    .reduce((sum, r) => sum + r.width * r.depth, 0);
  assert.ok(Math.abs(area - (64 - hole.width * hole.depth)) < 1e-6);
});
test('switching floors is transient and floor edits survive saves, undo, removal and redo', () => {
  const s = useStore.getState(),
    snapshot = () => gallerySetupFrom(useStore.getState());
  s.restoreSetup(migrateGallerySetup({ ...defaultGallerySetup(), schemaVersion: 3 }));
  const original = snapshot();
  const room = floorRooms(12, 9, original.walls, 3)[0];
  s.setRoomTexture(room, '2');
  s.addFloor();
  s.setFloorTexture('7');
  const building = snapshot();
  assert.equal(building.roomFinishes?.[0].textureId, '2');
  assert.equal(building.upperFloors![0].floorTextureId, '7');
  const count = useStore.getState().past.length;
  s.switchFloor(0);
  assert.deepEqual(snapshot(), building);
  assert.equal(useStore.getState().past.length, count);
  s.undo();
  assert.equal(useStore.getState().activeFloor, 1);
  s.redo();
  s.restoreSetup(JSON.parse(JSON.stringify(building)));
  s.switchFloor(1);
  s.removeTopFloor();
  assert.equal(snapshot().upperFloors, undefined);
  s.undo();
  assert.deepEqual(snapshot().upperFloors, building.upperFloors);
  s.redo();
  assert.deepEqual(snapshot().walls, original.walls);
  s.restoreSetup(original);
});
test('salon proposals form repeatable tiers on the chosen floor, respect frame spacing and keep oversized works in the library', () => {
  const setup = addUpperFloor(defaultGallerySetup()),
    floor = setup.upperFloors![0],
    wall = floor.walls[0];
  const arts: Artwork[] = Array.from({ length: 10 }, (_, i) => ({
    id: crypto.randomUUID(),
    title: 'Study ' + i,
    description: '',
    medium: '',
    year: null,
    pixelWidth: 500,
    pixelHeight: 450,
    physicalWidth: i === 9 ? 25 : 0.55,
    physicalHeight: null,
    mediaVersion: crypto.randomUUID(),
    bytes: 100,
    createdAt: 0,
  }));
  const lib = Object.fromEntries(arts.map((a) => [a.id, a]));
  const pinned = {
    id: crypto.randomUUID(),
    artworkId: arts[0].id,
    side: 1 as const,
    u: 3,
    elevation: 1.3,
    width: 0.55,
    height: 0.495,
    wallId: wall.id,
    frame: { style: 'wood' as const, thickness: 0.04, mount: 0.05, depth: 0.03 },
  };
  setup.placements = [pinned];
  const options = {
    style: 'salon' as const,
    floor: 1,
    ids: arts.map((a) => a.id),
    wallIds: [wall.id],
    gap: 0.18,
    elevation: 1.35,
    rearrange: false,
  };
  const result = planHanging(setup, lib, options),
    walls = Object.fromEntries(floor.walls.map((w) => [w.id, w]));
  assert.deepEqual(result, planHanging(setup, lib, options));
  assert.deepEqual(
    result.skipped.map((s) => s.id),
    [arts[0].id, arts[9].id],
  );
  assert.equal(result.placements[0], pinned);
  assert.equal(result.placed.length, 8);
  assert.ok(new Set(result.placed.map((p) => p.elevation)).size >= 2);
  for (const p of result.placed) {
    assert.equal(p.wallId, wall.id);
    assert.equal(placementIssue(p, walls), null);
    assert.ok(
      result.placements.every(
        (other) => other === p || !placementsOverlap(p, other, walls, options.gap),
      ),
    );
    assert.ok(navigation(setup).viewFor(p)!.y > EYE_HEIGHT);
  }
  assert.equal(
    gallerySetupSchema.safeParse({ ...setup, placements: result.placements }).success,
    true,
  );
});
