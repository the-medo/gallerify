import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { collections } from '../src/lib/experience.ts';
import { models } from '../src/lib/models.ts';

export async function verifyLamps({ page, browser }) {
  const button = (name, root = page) => root.getByRole('button', { name, exact: true });
  const press = (name) => button(name).click({ timeout: 12500 });
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const read = () =>
    page.evaluate(async () => {
      const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
      return gallerySetupFrom(useStore.getState());
    });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /shader|webgl|three|program|nan/i.test(m.text()))
      errors.push(m.text().slice(0, 600));
  });
  const position = async (x, z) => {
    await studio.getByLabel('X (m)', { exact: true }).fill(String(x));
    await studio.getByLabel('Z (m)', { exact: true }).fill(String(z));
  };
  const place = async (name, x, z) => {
    await position(x, z);
    await press('Place ' + name);
    await expect(button('Remove ' + name)).toBeVisible({ timeout: 3500 });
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
  assert.equal((await read()).placements.length, 3);
  await press('Studio tools');
  await press('Generate');
  await studio.getByLabel('Group artworks').selectOption('theme');
  await studio.getByLabel('Room style').selectOption('Lounge');
  await press('Preview exhibition');
  await expect(studio.locator('.curated-rooms')).toContainText('2 lamps');
  await press('Lighting');
  await press('Night');
  await press('Apply lighting');
  await press('Decor');
  await studio.getByLabel('Ceiling').selectOption('plaster');
  for (const [category, kinds] of Object.entries(collections)) {
    await press(category);
    if (category === 'My models') {
      await expect(studio.getByText('Import GLB / glTF')).toBeVisible();
      continue;
    }
    for (const kind of kinds) {
      await button(models[kind].name, studio).click();
      await expect
        .poll(() =>
          studio.locator('.model-preview canvas').evaluate(async (el) => {
            const { _roots } = await window.galleryTestFiber();
            const root = _roots.get(el)?.store.getState();
            let meshes = 0;
            root?.scene.traverse((o) => {
              if (o.isMesh) meshes++;
            });
            return meshes;
          }),
        )
        .toBeGreaterThan(2);
    }
  }
  console.log('All 29 built-in model previews mounted.');
  await press('Decor');
  await press('Lounge');
  await press('Sofa');
  await press('Pine finish');
  await studio.getByRole('slider', { name: 'Scale' }).press('ArrowRight');
  await place('sofa', 5.35, 3.8);
  await press('Coffee table');
  await place('coffee table', 5.45, 5);
  await press('Garden & art');
  await press('Olive tree');
  await place('olive tree', 7.4, 3.6);
  await studio.screenshot({ path: 'logs/lamps-decor.png' });
  await press('Display');
  await press('Easel');
  await place('easel', 7.8, 5.4);
  await press('Lamps');
  await press('Warm light color');
  await place('tripod lamp', 4, 4.7);
  const first = (await read()).experience.objects.at(-1);
  await press('Add another');
  await press('Cool light color');
  await position(7, 4.8);
  await press('Place tripod lamp');
  await expect(studio.getByRole('status')).toContainText('Leave space');
  await place('tripod lamp', 6.85, 4.8);
  const second = (await read()).experience.objects.at(-1);
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.lamp.color, second.lamp.color);
  await studio.getByLabel('Lamps on this floor').selectOption(first.id);
  await studio.getByRole('slider', { name: 'Brightness' }).press('ArrowRight');
  await press('Apply changes');
  const both = (await read()).experience.objects;
  assert.equal(both.at(-2).lamp.power, first.lamp.power + 0.5);
  assert.deepEqual(both.at(-1), second);
  await press('All off on this floor');
  assert.ok((await read()).experience.objects.filter((o) => o.lamp).every((o) => !o.lamp.on));
  await button('Undo', studio).click();
  assert.deepEqual((await read()).experience.objects, both);
  await press('Halo chandelier');
  await place('halo chandelier', 5.45, 5);
  await press('Track spot');
  await press('Rose light color');
  await studio.getByRole('slider', { name: 'Direction' }).press('ArrowRight');
  await studio.getByRole('slider', { name: 'Beam angle' }).press('ArrowRight');
  await studio.getByRole('slider', { name: 'Tilt' }).press('ArrowRight');
  await place('track spot', 6.9, 5.75);
  await press('Aim on plan');
  const target = await studio.getByRole('group', { name: 'Aim on plan' }).evaluate((el) => {
    const point = new DOMPoint(7.8, 5.4).matrixTransform(el.getScreenCTM());
    return { x: point.x, y: point.y };
  });
  await page.mouse.click(target.x, target.y);
  await press('Apply changes');
  const spot = (await read()).experience.objects.at(-1);
  assert.ok(Math.abs(spot.lamp.yaw - 69) < 5 && Math.abs(spot.lamp.tilt - 49) < 5);
  await studio.screenshot({ path: 'logs/lamps-studio.png' });
  await press('In gallery');
  await page.waitForTimeout(1250);
  await studio.screenshot({ path: 'logs/lamps-preview.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const category of ['Lamps', 'Decor']) {
    await press(category);
    await expect
      .poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThan(3);
    await studio.evaluate((el) => el.scrollTo(0, 0));
    await page.screenshot({ path: 'logs/lamps-mobile-' + category + '.png' });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await press('Close studio');
  const before = JSON.parse(JSON.stringify((await read()).experience));
  assert.equal(before.objects.length, 8);
  assert.equal(before.objects[0].scale, 1.01);
  await press('Layout');
  await press('2D plan');
  await expect(page.getByText('Floor plan / 2D', { exact: true })).toBeVisible();
  await press('3D view');
  await press('Share');
  await page.getByLabel('Exhibition title').fill('Evening study');
  await press('Publish exhibition');
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 15000 });
  const url = new URL(await page.getByLabel('Visitor link').inputValue());
  const visitor = await browser.newContext();
  try {
    const published = await (
      await visitor.request.get(url.origin + '/api/exhibitions/' + url.pathname.split('/').pop())
    ).json();
    assert.deepEqual(published.scene.experience, before);
  } finally {
    await visitor.close();
  }
  await page.reload();
  await expect(button('Play')).toBeVisible();
  assert.deepEqual((await read()).experience, before);
  await press('Play');
  await expect(button('Back to entrance')).toBeEnabled({ timeout: 25000 });
  const lights = () =>
    page.evaluate(async () => {
      const { _roots } = await window.galleryTestFiber();
      const root = _roots.get(document.querySelector('.walk-scene canvas'))?.store.getState();
      const found = [];
      root?.scene.traverse((o) => {
        if (o.userData.lampId)
          found.push([
            o.userData.lampId,
            o.type,
            o.intensity,
            '#' + o.color.getHexString(),
            o.distance,
            o.isSpotLight ? Math.round((o.angle * 180) / Math.PI) : null,
          ]);
      });
      return found;
    });
  await expect
    .poll(lights, { timeout: 15000 })
    .toEqual(
      before.objects
        .filter((o) => o.lamp)
        .map(({ lamp, kind, id }) => [
          id,
          kind === 'track' ? 'SpotLight' : 'PointLight',
          lamp.power,
          lamp.color,
          lamp.range,
          kind === 'track' ? lamp.beam : null,
        ]),
    );
  const aimed = await page.evaluate(async () => {
    const { _roots } = await window.galleryTestFiber();
    const root = _roots.get(document.querySelector('.walk-scene canvas')).store.getState();
    let result = null;
    root.scene.traverse((o) => {
      if (!o.userData.lampId || !o.isSpotLight) return;
      const from = o.getWorldPosition(o.position.clone()),
        dir = o.target.getWorldPosition(o.position.clone()).sub(from);
      const point = from.addScaledVector(dir, (1.5 - from.y) / dir.y);
      result = [point.x + 6, point.z + 4.5];
    });
    return result;
  });
  assert.ok(Math.hypot(aimed[0] - 7.8, aimed[1] - 5.4) < 0.12);
  if (await button('Exit').isVisible()) await page.keyboard.press('h');
  await expect(page.locator('.gallery-walk')).toHaveClass(/controls-hidden/);
  await page.waitForTimeout(650);
  await page.screenshot({ path: 'logs/lamps-walk.png' });
  await page.keyboard.press('Escape');
  await expect(button('Play')).toBeVisible();
  assert.deepEqual(errors, []);
  console.log(
    'Independent lamps, controls, duplicates, undo, decor, responsive editor, published scene and light sources in Walk passed.',
  );
}
