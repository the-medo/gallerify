import sharp from 'sharp';
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';

export async function verifyInteriors({ page, browser }) {
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const button = (name, root = page) => root.getByRole('button', { name, exact: true });
  const press = (name) => button(name).click({ timeout: 18000 });
  const field = (name) =>
    studio.getByRole(
      name.includes('(m)') ? 'spinbutton' : name === 'Rotation' ? 'slider' : 'combobox',
      { name, exact: true },
    );
  const fill = (name, n) => field(name).fill(String(n));
  const read = () =>
    page.evaluate(async () => {
      const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
      return gallerySetupFrom(useStore.getState());
    });
  const errors = [];
  function watch(p) {
    p.on('console', (m) => {
      if (m.type() === 'error' && /shader|webgl|three|program|nan/i.test(m.text()))
        errors.push(m.text().slice(0, 400));
    });
    p.on('pageerror', (e) => errors.push(e.message));
  }
  watch(page);
  const scene = (p = page, selector = '.inside-canvas canvas') =>
    p.locator(selector).evaluate(async (el) => {
      const { _roots } = await import(
        '/node_modules/.cache/gallery-browser-' + location.port + '/deps/@react-three_fiber.js'
      );
      const root = _roots.get(el)?.store.getState();
      const counts = { rugs: 0, joinery: 0, rooflights: 0, ceilings: 0, floors: [] };
      root?.scene.traverse((o) => {
        const u = o.userData;
        if (u.rug !== undefined) counts.rugs++;
        if (u.joinery) counts.joinery += o.count;
        if (u.rooflight !== undefined) counts.rooflights++;
        if (u.ceiling) counts.ceilings++;
        if (u.paving) counts.floors.push(u.paving);
      });
      return counts;
    });
  const shot = async (label) => {
    await page.waitForTimeout(600);
    await studio.screenshot({ path: 'logs/interiors-' + label + '.png' });
  };
  const tap = async (x, z) => {
    const point = await studio.getByLabel('Interior plan').evaluate(
      (el, [x, z]) => {
        const pt = new DOMPoint(x, z).matrixTransform(el.getScreenCTM());
        return { x: pt.x, y: pt.y };
      },
      [x, z],
    );
    await page.mouse.click(point.x, point.y);
  };
  for (const [study, x] of [
    [1, 4.52],
    [3, 7.72],
    [5, 6.12],
  ]) {
    await press('Hang Study ' + study);
    await press('Hang on this wall');
    await page.getByLabel('Width (m)', { exact: true }).fill('1.17');
    await page.getByLabel('Along wall (m)', { exact: true }).fill(String(x));
    await press('Apply placement');
  }
  await press('Studio tools');
  await press('Interiors');
  await press('Rooflights');
  await button('Add floor', studio).click();
  await expect(field('Editing floor')).toHaveValue('1');
  await field('Editing floor').selectOption('0');
  await press('Edit top floor');
  await expect(field('Editing floor')).toHaveValue('1');
  await expect(field('Roof profile')).toBeVisible();
  await button('Undo', studio).click();
  await expect(field('Editing floor')).toHaveValue('0');
  await press('Decor');
  async function place(name, x, z) {
    await fill('X (m)', x);
    await fill('Z (m)', z);
    await press('Place ' + name);
    await expect(button('Remove ' + name)).toBeVisible();
  }
  await place('bench', 6, 4.65);
  await press('Garden & art');
  await press('Olive tree');
  await place('olive tree', 3.86, 2.55);
  await press('Essentials');
  await press('Sculpture');
  await place('sculpture', 8.18, 2.55);
  await press('Interiors');
  await press('Sage salon');
  await expect.poll(async () => (await scene()).joinery, { timeout: 16000 }).toBeGreaterThan(20);
  await shot('salon');
  await press('Compare');
  await expect.poll(async () => (await scene()).joinery).toBe(0);
  await press('Show preview');
  await studio.getByLabel(/Apply to all/).check();
  await press('Apply to floor');
  assert.equal((await read()).experience.interiors.length, 3);
  await studio.getByLabel(/Apply to all/).uncheck();
  await tap(1.5, 4.5);
  await press('Nordic oak');
  await press('Apply to room');
  await tap(10, 4.5);
  await press('Clay atelier');
  await press('Apply to room');
  await tap(6, 4.5);
  await expect(field('Floor pattern')).toHaveValue('parquet');
  await press('Reset room');
  await expect.poll(async () => (await scene()).floors.length).toBe(2);
  await button('Undo', studio).click();
  await expect.poll(async () => (await scene()).floors.length).toBe(3);
  await press('Midnight');
  await press('Apply to room');
  await button('Undo', studio).click();
  assert.equal((await read()).experience.interiors.find((r) => r.x === 6).paving, 'parquet');
  await button('Redo', studio).click();
  await expect(field('Floor pattern')).toHaveValue('checker');
  await shot('midnight');
  await press('Rugs');
  await tap(6, 4.5);
  await fill('Width (m)', 3.4);
  await fill('Depth (m)', 3.8);
  await press('Add rug');
  await expect(button('Update rug')).toBeVisible();
  await shot('rug');
  await press('Add another');
  await fill('Width (m)', 2);
  await fill('Depth (m)', 2.85);
  await fill('Center X (m)', 1.55);
  await fill('Center Z (m)', 4.5);
  await field('Weave').selectOption('arches');
  await field('Rotation').press('ArrowRight');
  await press('Swap colors');
  await press('Add rug');
  assert.equal((await read()).experience.rugs.length, 2);
  await fill('Center X (m)', 0);
  await expect(button('Update rug')).toBeDisabled();
  await fill('Center X (m)', 1.55);
  await press('Remove rug');
  assert.equal((await read()).experience.rugs.length, 1);
  await button('Undo', studio).click();
  await press('Architecture');
  await press('Rooflights');
  await fill('Left (m)', 4.4);
  await fill('Top (m)', 1.75);
  await fill('Width (m)', 3.2);
  await fill('Depth (m)', 4.25);
  await press('Brass frame');
  await press('Add rooflight');
  await expect(button('Update rooflight')).toBeEnabled();
  await shot('vault');
  await press('Add another');
  await fill('Width (m)', 2);
  await fill('Depth (m)', 2.5);
  await fill('Left (m)', 4.5);
  await fill('Top (m)', 2);
  await expect(button('Add rooflight')).toBeDisabled();
  await expect(studio.getByRole('alert')).toContainText('between rooflights');
  await fill('Left (m)', 0.5);
  await field('Roof profile').selectOption('ridge');
  await press('Add rooflight');
  await expect.poll(async () => (await scene()).rooflights).toBe(2);
  await shot('ridge');
  await field('Roof profile').selectOption('grid');
  await press('Update rooflight');
  await button('Undo', studio).click();
  const before = JSON.parse(JSON.stringify(await read()));
  assert.deepEqual(
    before.architecture.rooflights.map((r) => r.style),
    ['vault', 'ridge'],
  );
  console.log(
    'Room and floor styles, 4 materials, rugs beneath furniture, roof openings, collisions and history passed.',
  );
  await press('Room finishes');
  await shot('studio');
  await page.setViewportSize({ width: 390, height: 844 });
  const canvas = studio.locator('.inside-canvas canvas');
  await canvas.evaluate((el) => (el.dataset.activePreview = 'true'));
  for (const name of ['Room finishes', 'Rooflights', 'Rugs']) {
    await press(name);
    await expect(canvas).toHaveAttribute('data-active-preview', 'true');
    await expect.poll(async () => (await scene()).joinery, { timeout: 10000 }).toBeGreaterThan(20);
    await expect
      .poll(async () => (await sharp(await canvas.screenshot()).stats()).channels[0].stdev, {
        timeout: 15000,
      })
      .toBeGreaterThan(10);
    await expect
      .poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThan(3);
  }
  await expect.poll(async () => (await scene()).rooflights).toBe(0);
  await studio.evaluate((el) => el.scrollTo(0, 0));
  await page.waitForTimeout(650);
  await page.screenshot({ path: 'logs/interiors-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await press('Close studio');
  await press('Layout');
  await press('2D plan');
  await expect(page.getByText('Floor plan / 2D', { exact: true })).toBeVisible();
  await press('3D view');
  await press('Share');
  await page.getByLabel('Exhibition title').fill('Rooms in daylight');
  await press('Publish exhibition');
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 20000 });
  const link = await page.getByLabel('Visitor link').inputValue();
  await page.reload();
  await expect(button('Play')).toBeEnabled({ timeout: 15000 });
  const after = await read();
  assert.deepEqual(after.architecture, before.architecture);
  assert.deepEqual(after.experience, before.experience);
  const guest = await browser.newContext({
    viewport: { width: 1376, height: 900 },
    reducedMotion: 'reduce',
  });
  try {
    const visitor = await guest.newPage();
    watch(visitor);
    await visitor.goto(link);
    await button('Enter gallery', visitor).click();
    await expect(button('Back to entrance', visitor)).toBeEnabled({ timeout: 25000 });
    const inspect = () => scene(visitor, '.walk-scene canvas');
    await expect.poll(async () => (await inspect()).rooflights, { timeout: 20000 }).toBe(2);
    const counts = await inspect();
    assert.equal(counts.rugs, 2);
    assert.ok(counts.joinery > 100 && counts.ceilings > 1);
    assert.deepEqual(counts.floors.sort(), ['checker', 'terrazzo', 'travertine']);
    if (await button('Exit', visitor).isVisible()) await visitor.keyboard.press('h');
    await visitor.waitForTimeout(800);
    await visitor.screenshot({ path: 'logs/interiors-walk.png' });
    assert.deepEqual(errors, []);
    console.log(
      'Mobile layout, 2D and 3D views, save, reload and a signed-out visit with both rooflights and rugs passed.',
    );
  } finally {
    await guest.close();
  }
}
