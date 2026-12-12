import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

export async function verifyFloors({ page, browser, origin }) {
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const editor = page.getByRole('region', { name: 'Gallery preview' });
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const document = () =>
    page.evaluate(async () => {
      const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
      return JSON.parse(JSON.stringify(gallerySetupFrom(useStore.getState())));
    });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await button(page, 'Finishes').click();
  await button(page, 'Select room 1').click();
  await button(page, 'Walnut boards').click();
  await expect(button(page, 'Use floor default')).toBeVisible();
  assert.equal((await document()).roomFinishes[0].textureId, '2');
  await button(editor, 'Add floor').click();
  await expect(editor.getByLabel('Editing floor')).toHaveValue('1');
  await button(page, 'Ivory terrazzo').click();
  const floorPlan = (await document()).upperFloors[0];
  assert.equal(floorPlan.floorTextureId, '5');
  await button(page, 'Studio tools').click();
  await button(studio, 'Auto hang').click();
  await studio.getByRole('radio', { name: /Salon wall/ }).check();
  await button(studio, 'Preview hanging').click();
  await expect(
    studio.getByRole('img', { name: 'Frontal preview of the salon arrangement' }),
  ).toBeVisible();
  await expect(studio.getByText('10 placements proposed.')).toBeVisible();
  await studio.screenshot({ path: 'logs/salon-proposal.png' });
  assert.equal((await document()).placements.length, 0);
  await studio.getByLabel('Spacing').selectOption('0.12');
  await expect(button(studio, 'Accept arrangement')).toBeDisabled();
  await button(studio, 'Preview hanging').click();
  await button(studio, 'Accept arrangement').click();
  const setup = await document();
  assert.equal(setup.placements.length, 10);
  assert.ok(new Set(setup.placements.map((p) => p.elevation)).size >= 2);
  assert.ok(setup.placements.every((p) => floorPlan.walls.some((w) => w.id === p.wallId)));
  await button(studio, 'Undo').click();
  assert.equal((await document()).placements.length, 0);
  await button(studio, 'Redo').click();
  await button(studio, 'Tour').click();
  await button(studio, 'Generate tour from arrangement').click();
  await button(studio, 'Floor plan').click();
  await studio.getByLabel('Editing floor').selectOption('0');
  await button(studio, 'Place entrance').click();
  const landing = await studio.locator('svg.floor-map').evaluate((svg, stair) => {
    const x = stair.x + (stair.axis === 'x' ? -0.6 : 0.65),
      z = stair.z + (stair.axis === 'z' ? -0.6 : 0.65);
    const p = new DOMPoint(x, z).matrixTransform(svg.getScreenCTM());
    return { x: p.x, y: p.y };
  }, floorPlan.stair);
  await page.mouse.click(landing.x, landing.y);
  await button(studio, 'Close studio').click();
  await button(editor, 'Play').click();
  const walking = page.getByRole('dialog', { name: 'Untitled gallery' });
  await expect(button(walking, 'Back to entrance')).toBeEnabled({ timeout: 30000 });
  const cameraY = () =>
    page.evaluate(async () => {
      const { _roots } = await window.galleryTestFiber();
      return _roots.get(document.querySelector('.walk-scene canvas')).store.getState().camera
        .position.y;
    });
  const alongX = floorPlan.stair.axis === 'x';
  for (const [key, up] of [
    [alongX ? 'd' : 's', true],
    [alongX ? 'a' : 'w', false],
  ]) {
    await page.keyboard.down(key);
    try {
      if (up) await expect.poll(cameraY, { timeout: 20000 }).toBeGreaterThan(4.44);
      else await expect.poll(cameraY, { timeout: 20000 }).toBeLessThan(1.61);
    } finally {
      await page.keyboard.up(key);
    }
  }
  await button(walking, 'Exit').click();
  await editor.getByLabel('Editing floor').selectOption('0');
  await expect(button(page, 'Select room 1')).toBeVisible();
  await button(page, 'Select room 1').click();
  await expect(button(page, 'Walnut boards')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Layout').click();
  await button(page, '2D plan').click();
  await expect(editor.getByText('Floor plan / 2D')).toBeVisible();
  await page.screenshot({ path: 'logs/multilevel-plan.png' });
  await button(page, '3D view').click();
  await button(page, 'Share').click();
  await page.getByLabel('Exhibition title').fill('Upstairs studies');
  await button(page, 'Publish exhibition').click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 30000 });
  const link = await page.getByLabel('Visitor link').inputValue();
  const slug = new URL(link).pathname.split('/').pop();
  const guest = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  try {
    const data = await (await guest.request.get(origin + '/api/exhibitions/' + slug)).json();
    assert.deepEqual(data.scene.upperFloors, setup.upperFloors);
    assert.deepEqual(data.scene.roomFinishes, setup.roomFinishes);
    const visitor = await guest.newPage();
    visitor.on('pageerror', (err) => errors.push(err.message));
    await visitor.goto(link);
    await button(visitor, 'Enter gallery').tap();
    const walk = visitor.getByRole('dialog');
    await expect(button(walk, 'Start tour')).toBeEnabled({ timeout: 30000 });
    await walk.getByLabel('Visit floor').selectOption('1');
    await expect(walk.locator('.walk-eyebrow')).toHaveText('Floor 2');
    await walk.screenshot({ path: 'logs/upstairs-visitor-mobile.png' });
    await walk.getByLabel('Visit floor').selectOption('0');
    await expect(walk.locator('.walk-eyebrow')).toHaveText('Ground floor');
    await button(walk, 'Start tour').tap();
    await expect(walk.locator('.walk-eyebrow')).toHaveText('Floor 2');
    await button(walk, 'Back to entrance').tap();
    await expect(walk.locator('.walk-eyebrow')).toHaveText('Ground floor');
    await button(walk, 'Exit').tap();
    await visitor.goto(link + '?work=' + setup.placements[0].id);
    await expect(button(walk, 'Start tour')).toBeEnabled({ timeout: 30000 });
    await expect(walk.locator('.walk-eyebrow')).toHaveText('Floor 2');
    await button(walk, 'Exit').tap();
  } finally {
    await guest.close();
  }
  await page.reload();
  await expect(editor.getByLabel('Editing floor')).toHaveValue('0');
  const reopened = await document();
  assert.deepEqual(reopened.placements, setup.placements);
  assert.deepEqual(reopened.upperFloors, setup.upperFloors);
  assert.deepEqual(reopened.roomFinishes, setup.roomFinishes);
  // A fresh generator must clear building data in a single undoable change.
  await button(page, 'Layout').click();
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('button', { name: /Generate/i })
    .first()
    .click();
  assert.equal((await document()).upperFloors, undefined);
  await button(page, 'Undo').click();
  assert.deepEqual((await document()).upperFloors, setup.upperFloors);
  assert.deepEqual(errors, []);
  console.log(
    'Verified room materials, floor selection, salon preview and acceptance, undo, regeneration, save/reload and published upstairs visits and tours on touch.',
  );
}
