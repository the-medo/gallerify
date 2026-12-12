import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

export async function verifyDrag({ page }) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const press = async (name) => button(name).click({ timeout: 15000 });
  const { first, other, side } = await page.evaluate(async () => {
    const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
    const { perimeter } = await import('/src/utils/floors.ts');
    const s = useStore.getState(),
      setup = gallerySetupFrom(s);
    const walls = perimeter(12, 9);
    const placements = [9, 10.4].map((u, i) => ({
      id: crypto.randomUUID(),
      artworkId: Object.values(s.artworks).find((a) => a.title === 'Study ' + (1 + i * 2)).id,
      u,
      side: 1,
      elevation: 1.35,
      width: 1,
      height: 2 / 3,
      wallId: walls[0].id,
    }));
    s.applyExhibition(
      { ...setup, walls, placements, activePresetId: null },
      'Two works by a corner',
    );
    return { first: placements[0], other: placements[1], side: walls[1].id };
  });
  const canvas = page.locator('.canvas-viewport canvas');
  const data = () =>
    page.evaluate(async (id) => {
      const { useStore } = await import('/src/store/store.ts');
      const state = useStore.getState();
      return {
        piece: state.placements.find((p) => p.id === id),
        order: state.placements.map((p) => p.id),
        undo: state.past.length,
      };
    }, first.id);
  const scene = (action, point) =>
    page.evaluate(
      async ({ action, point, id }) => {
        const { _roots } = await window.galleryTestFiber();
        const canvas = document.querySelector('.canvas-viewport canvas');
        const root = _roots.get(canvas)?.store.getState(),
          camera = root?.camera;
        if (!root?.controls) return;
        const rect = canvas.getBoundingClientRect();
        let node;
        root.scene.traverse((obj) => {
          if (obj.userData.placement === id) node = obj;
        });
        if (!node) return;
        if (action === 'above') {
          root.controls.setLookAt(0, 10, 0.001, 0, 0, 0, false);
          root.controls.update(0.016);
          camera.updateMatrixWorld();
          return true;
        }
        if (action === 'aim') {
          root.controls.setLookAt(0, 1.65, 2, 5, 1.35, -3.5, false);
          root.controls.update(0.016);
          camera.updateMatrixWorld();
          return true;
        }
        if (action === 'pose')
          return {
            pos: node.position.toArray(),
            camera: camera.position.toArray(),
            target: root.controls.getTarget(camera.position.clone(), false).toArray(),
            enabled: root.controls.enabled,
          };
        const vec = camera.position
          .clone()
          .set(...point)
          .project(camera);
        return [
          rect.left + ((vec.x + 1) * rect.width) / 2,
          rect.top + ((1 - vec.y) * rect.height) / 2,
        ];
      },
      { action, point, id: first.id },
    );
  const aim = async () => {
    await press('Edit in 3D');
    await canvas.scrollIntoViewIfNeeded();
    await expect.poll(() => scene('aim'), { timeout: 15000 }).toBe(true);
    await page.waitForTimeout(200);
  };
  const dragFrom = async () => {
    const { pos } = await scene('pose');
    // Grab away from the center to detect loss of the original grab offset.
    const point =
      pos[0] > 5.8 ? [pos[0], pos[1] + 0.1, pos[2] + 0.18] : [pos[0] + 0.18, pos[1] + 0.1, pos[2]];
    await page.mouse.move(...(await scene('project', point)));
    await page.mouse.down();
    await expect(canvas).toHaveAttribute('data-dragging', 'true');
  };
  const move = async (point, steps = 1) =>
    page.mouse.move(...(await scene('project', point)), { steps });
  const save = async () => {
    await press('Done editing');
    if (await button('Save').isEnabled()) await press('Save');
    await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
    await page.reload();
    await expect(button('Play')).toBeEnabled();
  };
  await aim();
  const original = await data(),
    before = await scene('pose');
  await dragFrom();
  const viewport = page.viewportSize(),
    originalHeight = (await canvas.boundingBox()).height;
  await page.setViewportSize({ ...viewport, height: viewport.height - 24 });
  await expect
    .poll(async () => (await canvas.boundingBox()).height)
    .toBeLessThan(originalHeight - 20);
  await move([4.58, 1.45, -4.363], 4);
  await expect.poll(async () => (await scene('pose')).pos[0]).toBeCloseTo(4.4, 1);
  assert.deepEqual(await data(), original);
  assert.equal((await scene('pose')).enabled, false);
  await page.mouse.up();
  const overlap = await data();
  assert.equal(overlap.undo, original.undo + 1);
  assert.deepEqual(overlap.order, original.order);
  assert.equal(overlap.piece.stackOrder, 1);
  assert.ok(Math.abs(overlap.piece.u - other.u) < 0.06);
  assert.deepEqual((await scene('pose')).camera, before.camera);
  await expect(page.locator('.arrange-bar small')).toContainText('on top');
  await save();
  assert.deepEqual((await data()).piece, overlap.piece);
  await aim();
  assert.ok((await scene('pose')).pos[2] > -4.36);
  console.log('Overlapping frames preserve list numbering and keep their drawing order on reload.');
  await dragFrom();
  await move([5.6, 1.45, -4.363], 3);
  await move([5.863, 1.45, -1.82], 8);
  await expect.poll(async () => (await scene('pose')).pos[2]).toBeCloseTo(-2, 1);
  await page.mouse.up();
  const turn = await data();
  assert.equal(turn.piece.wallId, side);
  assert.equal(turn.piece.side, 1);
  assert.ok(
    Math.abs(turn.piece.u - 2.5) < 0.055 && Math.abs(turn.piece.elevation - 1.35) < 0.055,
    JSON.stringify(turn),
  );
  await page.screenshot({ path: 'logs/drag-corner.png' });
  await press('Undo');
  assert.deepEqual((await data()).piece, overlap.piece);
  await press('Redo');
  assert.deepEqual((await data()).piece, turn.piece);
  await dragFrom();
  await move([3.18, 1.45, -4.363], 3);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual(await data(), turn);
  assert.equal((await scene('pose')).enabled, true);
  await dragFrom();
  await move([3.18, 1.45, -4.363], 3);
  await expect.poll(async () => (await scene('pose')).pos[0]).toBeCloseTo(3, 1);
  await move([3.18, 3.8, -4.363]);
  await page.mouse.up();
  const edge = await data();
  assert.equal(edge.piece.wallId, first.wallId);
  assert.ok(Math.abs(edge.piece.u - first.u) < 0.06);
  await save();
  assert.deepEqual((await data()).piece, edge.piece);
  console.log(
    'Corner transfer, grab offset, camera, undo, redo, Escape, off-wall release and saving passed.',
  );
  await press('Studio tools');
  const dialog = page.getByRole('dialog', { name: 'Studio tools' });
  await dialog.getByRole('button', { name: 'Wall view', exact: true }).click();
  const start = await dialog.locator('.wall-piece[aria-label="Study 1"]').boundingBox();
  const end = await dialog.locator('.wall-piece[aria-label="Study 3"]').boundingBox();
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2);
  await page.mouse.up();
  assert.ok(Math.abs((await data()).piece.u - other.u) < 0.06);
  await expect(dialog.getByText('Placed on top of another artwork.')).toBeVisible();
  console.log('Wall view accepts a deliberate overlap on a fast release.');
  await press('Close studio');
  await page.evaluate(async () => {
    const { useStore } = await import('/src/store/store.ts');
    const { defaults } = await import('/src/lib/experience.ts');
    const objects = [3, 8].map((x) => ({
      kind: 'bench',
      id: crypto.randomUUID(),
      floor: 0,
      x,
      z: 4.5,
      rotated: false,
    }));
    useStore.getState().edit('Add benches', { experience: { ...defaults, objects } });
  });
  await press('Edit in 3D');
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(() => scene('above')).toBe(true);
  await page.waitForTimeout(200);
  const benches = () =>
    page.evaluate(async () => {
      const { useStore } = await import('/src/store/store.ts');
      return useStore.getState().experience.objects;
    });
  const originalBenches = await benches();
  await move([-3, 0.482, 0]);
  await page.mouse.down();
  await expect(canvas).toHaveAttribute('data-dragging', 'true');
  await move([2, 0.482, 0.1], 5);
  await expect(page.locator('.arrange-bar small')).toContainText('Keeping clearance');
  await page.mouse.up();
  const [moved, stationary] = await benches();
  assert.deepEqual(stationary, originalBenches[1]);
  assert.ok(Math.abs(moved.x - stationary.x) < 0.06);
  assert.ok(Math.abs(moved.z - stationary.z) > 0.6 && Math.abs(moved.z - stationary.z) < 0.62);
  await press('Undo');
  assert.deepEqual(await benches(), originalBenches);
  console.log(
    'Dropping on another bench preserves clearance near the pointer, with one undo step.',
  );
  const { verifyPolish } = await import('./polish.browser.mjs');
  await verifyPolish({ page, dialog, press, move, scene, canvas, benches, dragFrom, first, other });
}
