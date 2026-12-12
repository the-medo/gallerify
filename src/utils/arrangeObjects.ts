import { overhead, type Furnishing } from '../lib/experience.ts';
import { degreesOf, footprint } from './furnishing.ts';

export const clean = (n: number) => Math.round(n * 10000) / 10000;
export function centre(items: Furnishing[]) {
  const box = items.map(footprint);
  const left = Math.min(...box.map((b) => b.x)),
    right = Math.max(...box.map((b) => b.x + b.width)),
    back = Math.min(...box.map((b) => b.z)),
    front = Math.max(...box.map((b) => b.z + b.depth));
  return { x: clean((left + right) / 2), z: clean((back + front) / 2), left, right, front, back };
}
export const unchanged = { x: 0, z: 0, turn: 0, scale: 1, rise: 0 };
export type Adjustment = typeof unchanged;
export function adjust(items: Furnishing[], delta: Adjustment, origin = centre(items)) {
  const rad = (delta.turn * Math.PI) / 180,
    cos = Math.cos(rad),
    sin = Math.sin(rad);
  return items.map((o) => {
    const x = (o.x - origin.x) * delta.scale,
      z = (o.z - origin.z) * delta.scale;
    return {
      ...o,
      x: clean(origin.x + delta.x + x * cos + z * sin),
      z: clean(origin.z + delta.z + z * cos - x * sin),
      ...(delta.turn ? { angle: clean((degreesOf(o) + (delta.turn % 360) + 360) % 360) } : {}),
      ...(delta.scale !== 1 && !o.lamp && o.kind !== 'column'
        ? { scale: clean((o.scale ?? 1) * delta.scale) }
        : {}),
      ...(delta.rise && o.kind !== 'column'
        ? overhead(o.kind) && o.lamp
          ? { lamp: { ...o.lamp, drop: clean((o.lamp.drop ?? 0) - delta.rise) } }
          : { lift: clean((o.lift ?? 0) + delta.rise) }
        : {}),
    };
  });
}
export function copies(items: Furnishing[]) {
  const groups = new Map<string, string>();
  return items.map((item) => {
    const { groupId } = item;
    if (groupId && !groups.has(groupId)) groups.set(groupId, crypto.randomUUID());
    return {
      ...item,
      id: crypto.randomUUID(),
      ...(groupId ? { groupId: groups.get(groupId) } : {}),
    };
  });
}
export type Alignment =
  | 'Left'
  | 'Right'
  | 'Front'
  | 'Back'
  | 'Center X'
  | 'Center Z'
  | 'Space X'
  | 'Space Z';
export function align(items: Furnishing[], mode: Alignment) {
  const { left, right, front, back, x, z } = centre(items);
  if (mode === 'Space X' || mode === 'Space Z') {
    const axis = mode === 'Space X' ? 'x' : 'z',
      sorted = [...items].sort((a, b) => a[axis] - b[axis]);
    const first = sorted[0][axis],
      step = (sorted[sorted.length - 1][axis] - first) / (items.length - 1);
    return sorted.map((o, i) => ({ ...o, [axis]: clean(first + step * i) }));
  }
  return items.map((o) => {
    const { width, depth } = footprint(o);
    switch (mode) {
      case 'Left':
        return { ...o, x: clean(left + width / 2) };
      case 'Right':
        return { ...o, x: clean(right - width / 2) };
      case 'Front':
        return { ...o, z: clean(front - depth / 2) };
      case 'Back':
        return { ...o, z: clean(back + depth / 2) };
      case 'Center X':
        return { ...o, x };
      case 'Center Z':
        return { ...o, z };
    }
  });
}
export function replace(items: Furnishing[], next: Furnishing[]) {
  const changes = new Map(next.map((o) => [o.id, o]));
  return items.map((o) => changes.get(o.id) ?? o);
}
// A group pivots around the active piece when it is edited individually.
export function editMember(items: Furnishing[], current: Furnishing, piece: Furnishing) {
  if (!current.groupId) return replace(items, [piece]);
  const siblings = items.filter(
    (o) => o.id !== current.id && o.floor === current.floor && o.groupId === current.groupId,
  );
  const shifted = adjust(
    siblings,
    {
      ...unchanged,
      x: piece.x - current.x,
      z: piece.z - current.z,
      turn: degreesOf(piece) - degreesOf(current),
    },
    { ...centre([current]), x: current.x, z: current.z },
  );
  return replace(items, [piece, ...shifted]);
}
