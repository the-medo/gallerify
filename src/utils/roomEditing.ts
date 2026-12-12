import { defaults, MAX_LAMPS, type FloorPoint } from '../lib/experience.ts';
import type { GallerySetup } from '../lib/gallery.ts';
import type { FinishScheme } from '../lib/interiors.ts';
import { clean, copies } from './arrangeObjects.ts';
import { decorIssue } from './directEditing.ts';
import { floorsOf, inRoom, type FloorRoom } from './floors.ts';

export function measureRoom(room: FloorRoom) {
  const x = Math.min(...room.areas.map((a) => a.x)),
    z = Math.min(...room.areas.map((a) => a.z));
  const width = Math.max(...room.areas.map((a) => a.x + a.width)) - x;
  const depth = Math.max(...room.areas.map((a) => a.z + a.depth)) - z;
  const area = room.areas.reduce((sum, a) => sum + a.width * a.depth, 0);
  return { x, z, width: clean(width), depth: clean(depth), area: clean(area) };
}

export function previewRoom(
  setup: GallerySetup,
  floor: number,
  target: FloorRoom,
  action: { style: FinishScheme } | { source: FloorRoom; furnish: boolean },
) {
  const exp = setup.experience ?? defaults;
  const anchor = { floor, ...target.label };
  const here = (p: FloorPoint) => p.floor === floor && inRoom(target, p);
  const changes: Partial<GallerySetup> = {};
  if ('style' in action) {
    const interiors = [
      ...(exp.interiors ?? []).filter((f) => !here(f)),
      { ...action.style, ...anchor },
    ];
    changes.experience = { ...exp, interiors };
  } else {
    const { source, furnish } = action;
    if (source === target) return 'Choose another room to copy from.';
    const there = (p: FloorPoint) => p.floor === floor && inRoom(source, p);
    if (furnish) {
      const a = measureRoom(source),
        b = measureRoom(target);
      const shift = <T extends FloorPoint>(p: T) => ({
        ...p,
        x: clean(p.x + b.x - a.x + (b.width - a.width) / 2),
        z: clean(p.z + b.z - a.z + (b.depth - a.depth) / 2),
      });
      const objects = copies(exp.objects.filter((o) => there(o) && !o.hidden)).map(shift);
      const rugs = (exp.rugs ?? [])
        .filter(there)
        .map((r) => shift({ ...r, id: crypto.randomUUID() }));
      if (!objects.length && !rugs.length) return 'The source room has no visible furnishings.';
      if (!objects.every(here) || !rugs.every(here))
        return 'Choose a room with space for the whole arrangement.';
      const next = {
        ...exp,
        objects: [...exp.objects, ...objects],
        rugs: [...(exp.rugs ?? []), ...rugs],
      };
      if (
        next.objects.length > 80 ||
        next.objects.filter((o) => o.lamp).length > MAX_LAMPS ||
        next.rugs.length > 64
      )
        return 'Keep within 80 pieces, 12 lamps and 64 rugs.';
      const issue = decorIssue(setup, { ...setup, experience: next });
      if (issue) return issue;
      changes.experience = next;
    } else {
      const transfer = <T extends FloorPoint>(list?: T[]) => {
        const value = list?.slice().reverse().find(there);
        const rest = list?.filter((p) => !here(p));
        if (value) rest!.push({ ...value, ...anchor });
        return rest;
      };
      const finishes = floorsOf(setup)[floor].roomFinishes ?? [];
      const texture = finishes
        .slice()
        .reverse()
        .find((f) => inRoom(source, f));
      changes.roomFinishes = finishes.filter((f) => !inRoom(target, f));
      if (texture) changes.roomFinishes.push({ ...texture, ...target.label });
      if (setup.lighting)
        changes.lighting = { ...setup.lighting, rooms: transfer(setup.lighting.rooms) };
      changes.experience = {
        ...exp,
        interiors: transfer(exp.interiors),
        roomAudio: transfer(exp.roomAudio),
      };
    }
  }
  if (
    [
      changes.experience?.interiors,
      changes.experience?.roomAudio,
      changes.lighting?.rooms,
      changes.roomFinishes,
    ].some((a) => a && a.length > 480)
  )
    return 'Remove a room override before adding another.';
  // edit() applies room finishes to the active floor. Build the matching preview without changing the saved plan.
  const scene = { ...setup, ...changes };
  if (floor && changes.roomFinishes) {
    scene.roomFinishes = setup.roomFinishes;
    scene.upperFloors = setup.upperFloors?.map((p, i) =>
      i === floor - 1 ? { ...p, roomFinishes: changes.roomFinishes } : p,
    );
  }
  return { scene, changes };
}
