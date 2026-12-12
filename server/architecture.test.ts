import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultGallerySetup, migrateGallerySetup, type GallerySetup } from '../src/lib/gallery.ts';
import { exhibitionScene } from '../src/lib/publication.ts';
import { gallerySetupFrom, useStore } from '../src/store/store.ts';
import { type Courtyard, type Curve } from '../src/utils/architecture.ts';
import { placementIssue } from '../src/utils/artworkGeometry.ts';
import { addUpperFloor, buildingIssue } from '../src/utils/building.ts';
import { mergeWalls, splitWall } from '../src/utils/editWalls.ts';
import { cutCourtyards, perimeter, stairRect } from '../src/utils/floors.ts';
import { navigation, clearLine } from '../src/utils/navigation.ts';
import { windowGaps, wallIssue, wallPanels } from '../src/utils/wallGeometry.ts';
import { gallerySetupSchema } from './galleries.ts';
import type { TWall } from '../src/utils/types.ts';

const curve: Curve = {
  id: crypto.randomUUID(),
  floor: 0,
  x: 6,
  z: 4.5,
  radius: 1.5,
  start: 120,
  sweep: 120,
  thickness: 0.2,
  height: 2.25,
  finish: 'clay',
};
const yard: Courtyard = {
  id: crypto.randomUUID(),
  floor: 0,
  x: 5,
  z: 3,
  width: 2,
  depth: 3,
  finish: 'garden',
};
const pane = { start: 3, end: 5, sill: 0.65, top: 2 };
function setup(): GallerySetup {
  const walls = perimeter(12, 9);
  walls[0].windows = [pane];
  return { ...defaultGallerySetup(), walls, architecture: { curves: [curve], courtyards: [yard] } };
}

test('windows cut just the visible wall, reserve both faces and keep a solid walking barrier', () => {
  const plan = setup();
  const wall = plan.walls[0],
    map = Object.fromEntries(plan.walls.map((w) => [w.id, w]));
  const panels = wallPanels(wall, map).filter((p) => p.start === 3);
  assert.deepEqual(
    panels.map((p) => [p.bottom, p.top]),
    [
      [-0.25, 0.65],
      [2, 2.25],
    ],
  );
  const nav = navigation(plan);
  assert.ok(nav.move({ x: -2, z: -3, y: 1.6 }, { x: 0, z: -3 }).z > -4.2);
  for (const side of [1, -1] as const) {
    const p = {
      wallId: wall.id,
      id: 'p',
      artworkId: 'a',
      u: 4,
      side,
      elevation: 1.4,
      width: 0.5,
      height: 0.4,
    };
    assert.match(placementIssue(p, map)!, /window/);
    assert.equal(placementIssue({ ...p, elevation: 0.31 }, map), null);
    assert.equal(placementIssue({ ...p, u: 7 }, map), null);
  }
  for (const changes of [
    { glass: true },
    { height: 1.7 },
    { windows: [pane, pane] },
    { openings: [{ start: 4, end: 6 }] },
    { windows: [{ ...pane, sill: -1 }] },
  ]) {
    const next = { ...wall, ...changes };
    assert.ok(wallIssue(next, 12, 9, [next]));
    assert.equal(gallerySetupSchema.safeParse({ ...plan, walls: [next] }).success, false);
  }
});
test('suggested window gaps clear previous panes, doorways, ends and junctions', () => {
  const { walls } = setup();
  const wall = walls[0];
  wall.openings = [{ start: 1, end: 2 }];
  walls.push({
    ...walls[1],
    id: crypto.randomUUID(),
    line: { start: { x: 8, y: 0 }, end: { x: 8, y: 2 } },
  });
  const map = Object.fromEntries(walls.map((w) => [w.id, w]));
  const gaps = windowGaps(wall, map);
  assert.deepEqual(gaps, [
    { start: 0.17, end: 0.9 },
    { start: 2.1, end: 2.9 },
    { start: 5.1, end: 7.83 },
    { start: 8.17, end: 11.83 },
  ]);
  const full = {
    ...wall,
    windows: [pane, ...gaps.map((g) => ({ ...pane, ...g }))].sort((a, b) => a.start - b.start),
  };
  assert.equal(wallIssue(full, 12, 9, walls), null);
  assert.deepEqual(windowGaps(full, map), []);
  assert.deepEqual(windowGaps({ ...wall, glass: true }, map), []);
  const reverse = { ...wall, line: { start: wall.line.end, end: wall.line.start } };
  assert.deepEqual(windowGaps(reverse, map), [gaps[0], gaps[1], { start: 5.1, end: 11.83 }]);
});
test('wall split and reversed merge translate windows without losing sill or head heights', () => {
  const plan = setup(),
    w = plan.walls[0];
  assert.throws(() => splitWall(plan, w, 4, crypto.randomUUID()), /window/);
  const split = splitWall(plan, w, 2, crypto.randomUUID());
  const [a, b] = split.walls;
  assert.deepEqual(b.windows, [{ ...pane, start: 1, end: 3 }]);
  const reversed = {
    ...b,
    line: { start: b.line.end, end: b.line.start },
    windows: [{ ...pane, start: 7, end: 9 }],
  };
  const merged = mergeWalls({ ...plan, ...split }, a, reversed);
  assert.deepEqual(merged.walls[0].windows, [pane]);
  assert.throws(() => mergeWalls({ ...plan, ...split }, a, { ...b, glass: true }), /materials/);
});
test('clear glass keeps its door, blocks walking and cannot support even a frame spanning a seam', () => {
  const plan = setup();
  const glass: TWall = {
    id: crypto.randomUUID(),
    line: { start: { x: 1, y: 2 }, end: { x: 7, y: 2 } },
    textureId: '1',
    doors: false,
    glass: true,
    openings: [{ start: 2, end: 3 }],
  };
  plan.walls.push(glass);
  const nav = navigation(gallerySetupSchema.parse(plan));
  assert.ok(!nav.reachable({ x: 0, z: -2.5 }));
  assert.ok(nav.reachable({ x: -2.5, z: -2.5 }));
  const next = {
    ...glass,
    id: crypto.randomUUID(),
    glass: false,
    openings: [],
    line: { start: { x: 7, y: 2 }, end: { x: 10, y: 2 } },
  };
  assert.match(
    placementIssue(
      {
        wallId: next.id,
        id: 'p',
        artworkId: 'a',
        u: 0.1,
        side: 1,
        elevation: 1.2,
        width: 1,
        height: 1,
      },
      { [glass.id]: glass, [next.id]: next },
    )!,
    /solid wall/,
  );
});
test('curved dividers block movement along the arc, leave the centre clear and route around the ends', () => {
  for (const finish of ['glass', 'clay'] as const) {
    const plan = setup();
    plan.architecture!.curves = [{ ...curve, finish }];
    const scene = exhibitionScene(gallerySetupSchema.parse(plan));
    assert.deepEqual(scene.architecture, plan.architecture);
    const nav = navigation(scene),
      from = { x: 0, z: 0, y: 1.6 },
      to = { x: -3, z: 0 };
    assert.ok(nav.reachable(from));
    assert.ok(!nav.reachable({ x: -1.5, z: 0 }));
    assert.ok(nav.move(from, { x: -3, z: 0 }).x > -1.3);
    const path = nav.path(from, to)!;
    assert.ok(path.length > 1);
    for (const [i, p] of path.entries()) assert.ok(clearLine(path[i - 1] ?? from, p, nav.space));
  }
  for (const changes of [{ radius: 0 }, { sweep: 360 }, { floor: 2 }, { x: 1.7 }, { height: 4 }]) {
    const plan = setup();
    plan.architecture!.curves = [{ ...curve, ...changes }];
    assert.ok(buildingIssue(plan));
    assert.equal(gallerySetupSchema.safeParse(plan).success, false);
  }
});

test('courtyards cut the top floor only, avoid stairs, and follow history and floor removal', () => {
  const plan = setup();
  assert.throws(() => addUpperFloor(plan), /courtyard/);
  const roof = { x: 0, z: 0, width: 12, depth: 9 };
  const area = (level: number) =>
    cutCourtyards(roof, plan, level).reduce((a, r) => a + r.width * r.depth, 0);
  assert.equal(area(0), 102);
  assert.equal(area(1), 108);
  const building = addUpperFloor(defaultGallerySetup());
  building.architecture = { curves: [], courtyards: [yard] };
  assert.match(buildingIssue(building)!, /open sky/);
  const well = stairRect(building.upperFloors![0].stair);
  building.architecture.courtyards = [{ ...yard, ...well, floor: 1 }];
  assert.match(buildingIssue(building)!, /stairwell/);
  building.architecture.courtyards = [{ ...yard, floor: 1 }];
  assert.equal(buildingIssue(building), null);
  const store = useStore.getState();
  store.restoreSetup(building);
  store.removeTopFloor();
  assert.ok(!useStore.getState().architecture?.courtyards.length);
  store.undo();
  assert.deepEqual(gallerySetupFrom(useStore.getState()).architecture, building.architecture);
  store.redo();
  assert.ok(!useStore.getState().upperFloors?.length);
  assert.equal(
    migrateGallerySetup({ ...defaultGallerySetup(), schemaVersion: 6 }).architecture,
    undefined,
  );
});
