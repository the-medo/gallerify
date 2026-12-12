import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

export async function verifyPolish({
  page,
  dialog,
  press,
  move,
  scene,
  canvas,
  benches,
  dragFrom,
  first,
  other,
}) {
  const data = () =>
    page.evaluate(async () => {
      const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
      const s = useStore.getState();
      return { ...gallerySetupFrom(s), picked: s.selectedPlacementId, object: s.selectedObjectId };
    });
  const actions = () => page.locator('.decorate-menu summary').click();
  const status = page.locator('.arrange-bar small');
  await scene('above');
  await move([-3, 0.482, 0]);
  await page.keyboard.down('Alt');
  await page.mouse.down();
  await move([-3, 0.482, -1.5], 4);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await benches()).length).toBe(3);
  const added = (await benches())[2];
  assert.ok(Math.abs(added.z - 3) < 0.03);
  await page.keyboard.press('Shift+R');
  await expect.poll(async () => (await benches()).length).toBe(4);
  const again = (await benches())[3];
  assert.ok(Math.abs(again.z - 1.5) < 0.05);
  await actions();
  await page.getByLabel('Replace model').selectOption('chair');
  assert.deepEqual((await benches())[3], { ...again, kind: 'chair' });
  for (let i = 0; i < 3; i++) await press('Undo');
  assert.equal((await benches()).length, 2);
  console.log('Alt-drag, repeated spacing and an in-place furniture swap passed.');
  await scene('aim');
  await dragFrom();
  await page.mouse.up();
  await page.getByLabel('Pick underneath').selectOption(other.id);
  assert.equal((await data()).picked, other.id);
  await page.getByLabel('Pick underneath').selectOption(first.id);
  await page.keyboard.down('Alt');
  await dragFrom();
  await move([3.18, 1.45, -4.363], 5);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(status).toContainText('Copy placed');
  const copied = await data();
  assert.equal(copied.placements.length, 3);
  assert.ok(Math.abs(copied.placements[2].u - 9) < 0.04);
  await actions();
  await press('Repeat last action');
  const repeated = await data();
  assert.equal(repeated.placements.length, 4);
  assert.ok(Math.abs(repeated.placements[3].u - 7.6) < 0.08);
  await press('Undo');
  await press('Undo');
  console.log('Overlapping artwork selection, copying and repeat from Actions passed.');
  await scene('aim');
  const before = await scene('pose');
  await dragFrom();
  const rect = await canvas.boundingBox();
  await page.mouse.move(rect.x + rect.width - 8, rect.y + rect.height / 2);
  await expect.poll(async () => (await scene('pose')).camera).not.toEqual(before.camera);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await scene('aim');
  const point = await scene('project', before.pos);
  await page.mouse.dblclick(...point);
  await expect.poll(async () => (await scene('pose')).target[0]).toBeCloseTo(before.pos[0], 1);
  await page.waitForTimeout(600);
  const focused = await scene('pose');
  assert.ok(Math.abs(focused.camera[2] - before.pos[2]) < 2.1);
  await page.mouse.move(rect.x + rect.width * 0.12, rect.y + rect.height * 0.25);
  await page.mouse.wheel(0, -110);
  await expect
    .poll(async () => (await scene('pose')).camera[2])
    .toBeLessThan(focused.camera[2] - 0.01);
  await page.waitForTimeout(500);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width * 0.16, rect.y + rect.height * 0.25, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await scene('pose')).target[0]).toBeCloseTo(before.pos[0], 1);
  console.log('Edge panning, cancellation, double-click approach, wheel zoom and orbit passed.');
  await press('Done editing');
  await press('Studio tools');
  const tab = async (name) => dialog.getByRole('button', { name, exact: true }).click();
  await tab('Wall view');
  await dialog.getByLabel('Pick artwork').selectOption(first.id);
  await dialog.getByLabel('Frame', { exact: true }).selectOption('wood');
  await tab('Apply frame');
  await tab('Copy frame');
  await dialog.getByLabel('Pick artwork').selectOption(other.id);
  await tab('Paste frame');
  assert.ok((await data()).placements.every((p) => p.frame?.style === 'wood'));
  const frame = dialog.locator('.wall-piece[aria-pressed=true]');
  const frameBox = await frame.boundingBox();
  await page.mouse.move(frameBox.x + frameBox.width / 2, frameBox.y + frameBox.height / 2);
  await page.keyboard.down('Alt');
  await page.mouse.down();
  await page.mouse.move(frameBox.x - frameBox.width, frameBox.y + frameBox.height / 2, {
    steps: 4,
  });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  assert.equal((await data()).placements.length, 3);
  await tab('Repeat last action');
  assert.equal((await data()).placements.length, 4);
  await tab('Undo');
  await tab('Undo');
  await tab('Floor plan');
  await dialog.getByLabel('end x (m)').fill('10');
  await tab('Apply wall');
  const changed = await data();
  assert.equal(changed.placements.length, 2);
  assert.ok(changed.placements.every((p) => Math.abs(p.u - (10.4 * 10) / 12) < 0.065));
  await tab('Undo');
  console.log('Frame clipboard and wall resizing with an overlapping pair passed.');
  await page.evaluate(async () => {
    const { useStore } = await import('/src/store/store.ts');
    const s = useStore.getState();
    s.edit('Stale stop', {
      tour: [
        { placementId: s.placements[0].id, seconds: 4, caption: 'Good' },
        { placementId: crypto.randomUUID(), seconds: 4, caption: 'Lost' },
      ],
    });
  });
  const image = '**/api/artworks/' + first.artworkId + '/media/*/inspection';
  await page.route(image, (route) =>
    route.request().method() === 'HEAD' ? route.fulfill({ status: 503 }) : route.continue(),
  );
  await tab('Health check');
  const health = dialog.locator('.health');
  await expect(health).toContainText('6 media files checked');
  await expect(health.locator('.health-issue').filter({ hasText: 'File unavailable' })).toHaveCount(
    1,
  );
  await expect(health.locator('.health-issue').filter({ hasText: 'Stop 2' })).toHaveCount(1);
  await dialog.screenshot({ path: 'logs/polish-health.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(3);
  await dialog.screenshot({ path: 'logs/polish-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await health.locator('.health-issue').filter({ hasText: 'Stop 2' }).click();
  await expect(dialog.locator('.tour-stops li').nth(1)).toBeFocused();
  await tab('Undo');
  await page.unroute(image);
  await tab('Health check');
  await expect(health).toContainText('6 media files checked');
  await expect(health.locator('.health-issue').filter({ hasText: 'File unavailable' })).toHaveCount(
    0,
  );
  await health.locator('.health-issue').filter({ hasText: 'Overlap' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel('Focus artwork')).toHaveValue(first.id);
  await expect(status).toContainText('Overlaps');
  await press('Done editing');
  await press('Share');
  await press('Check gallery health');
  await expect(health).toContainText('6 media files checked');
  console.log(
    'Health check, media outage and retry, mobile layout, tour and selection jumps and Share entry passed.',
  );
}
