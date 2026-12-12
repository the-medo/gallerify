import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { modelFixture } from './model-fixture.ts';

export async function verifyDesign({ page, browser }) {
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const button = (name, root = page) => root.getByRole('button', { name, exact: true });
  const press = (name) => button(name).click({ timeout: 17000 });
  const read = () =>
    page.evaluate(async () => {
      const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
      return gallerySetupFrom(useStore.getState());
    });
  const errors = [];
  function monitor(p) {
    p.on('console', (m) => {
      if (m.type() === 'error' && /shader|webgl|three|program|nan/i.test(m.text()))
        errors.push(m.text().slice(0, 600));
    });
    p.on('pageerror', (e) => errors.push(e.message));
  }
  monitor(page);
  const length = () => read().then((v) => v.experience?.objects.length ?? 0);
  async function place(name, x, z) {
    const n = await length();
    await studio.getByLabel('X (m)', { exact: true }).fill(String(x));
    await studio.getByLabel('Z (m)', { exact: true }).fill(String(z));
    await press('Place ' + name);
    if ((await length()) !== n + 1)
      throw new Error(name + ' ' + (await studio.locator('[role=status]').allTextContents()));
  }
  async function slider(name, value) {
    await studio.getByRole('slider', { name, exact: true }).evaluate((el, n) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(n));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
  }
  const { glb, gltf, bin } = modelFixture();
  await press('Studio tools');
  await press('Decor');
  await studio.getByLabel('Ceiling').selectOption('plaster');
  await press('My models');
  const upload = studio.getByLabel('Upload 3D model');
  await expect(button('Import GLB / glTF')).toBeEnabled();
  await upload.setInputFiles({ name: 'Jade.glb', mimeType: 'model/gltf-binary', buffer: glb });
  const model = studio.getByRole('combobox', { name: '3D model' });
  await expect(model).not.toHaveValue('', { timeout: 10000 });
  const first = await model.inputValue();
  await slider('Rotation', 32);
  await slider('Scale', 84);
  await slider('Lift', 0.12);
  await slider('Glow', 0.4);
  await expect
    .poll(
      () =>
        studio.locator('.model-preview canvas').evaluate(async (el) => {
          const { _roots } = await window.galleryTestFiber();
          let count = 0;
          _roots
            .get(el)
            ?.store.getState()
            .scene.traverse((o) => {
              if (o.isMesh && o.geometry.attributes.position.count === 1053) count++;
            });
          return count;
        }),
      { timeout: 12000 },
    )
    .toBe(1);
  await studio.screenshot({ path: 'logs/design-model.png' });
  await place('imported model', 4.15, 4.35);
  await press('Essentials');
  await press('Pedestal');
  await model.selectOption(first);
  await place('pedestal', 5.45, 4.55);
  await press('Arrange');
  await press('Select all');
  await press('Center Z');
  await press('Apply arrangement');
  await press('Group');
  const grouped = (await read()).experience.objects;
  assert.ok(grouped[0].groupId && grouped[0].groupId === grouped[1].groupId);
  assert.equal(grouped[0].z, grouped[1].z);
  await press('Duplicate');
  await studio.getByLabel('Move X (m)').fill('3');
  await studio.getByLabel('Turn (°)').fill('15');
  await studio.screenshot({ path: 'logs/design-arrange.png' });
  await press('Place copies');
  assert.equal(await length(), 4);
  const copies = (await read()).experience.objects.slice(-2);
  assert.notEqual(copies[0].groupId, grouped[0].groupId);
  assert.equal(copies[0].angle, 47);
  await button('Undo', studio).click();
  assert.equal(await length(), 2);
  await button('Redo', studio).click();
  await studio.locator('.arrange-list button').first().click();
  await press('Clear selection');
  await studio.locator('.arrange-list button').first().click();
  await expect(studio.getByText('2 selected')).toBeVisible();
  await press('Decor');
  await press('Display');
  await press('Easel');
  const choose = async (n) =>
    studio.getByRole('combobox', { name: 'Display artwork' }).selectOption({ label: 'Study ' + n });
  await choose(1);
  await place('easel', 7.9, 2.25);
  await press('Display panel');
  await choose(2);
  await place('display panel', 6, 1.35);
  await press('Glass case');
  await choose(3);
  await place('glass case', 4.25, 2.1);
  await studio.screenshot({ path: 'logs/design-display.png' });
  await press('My models');
  await expect(button('Import GLB / glTF')).toBeEnabled();
  await upload.setInputFiles([
    { name: 'Loop.gltf', mimeType: 'model/gltf+json', buffer: gltf('Loop.bin') },
    { name: 'Loop.bin', mimeType: 'application/octet-stream', buffer: bin },
  ]);
  await expect(studio.getByText('Added to your private model library.')).toBeVisible({
    timeout: 10000,
  });
  await place('imported model', 1.45, 2.5);
  const last = (await read()).experience.objects.at(-1);
  assert.notEqual(last.modelId, first);
  console.log(
    'Both imports, size, elevation, rotation, group, alignment, duplication and display mounts passed.',
  );
  await press('Lamps');
  await press('Halo chandelier');
  await slider('Drop', 0.16);
  await place('halo chandelier', 6, 4.3);
  await press('Track spot');
  await place('track spot', 6, 2.7);
  await press('Lighting');
  await press('Night');
  await studio.getByLabel('Preset name').fill('Evening');
  await press('Save preset');
  await press('Day');
  await press('Apply lighting');
  await press('Lamps');
  await press('All off on this floor');
  await press('Lighting');
  await studio.getByLabel('Saved lighting').selectOption('Evening');
  await press('Preview preset');
  await press('Apply lighting');
  await press('Tour');
  await press('Generate tour from arrangement');
  await expect(studio.locator('.tour-stops li')).toHaveCount(3);
  const before = JSON.parse(JSON.stringify(await read()));
  assert.equal(before.tour.length, 3);
  // Unmount the editor renderer so Export has to fetch its own models.
  await press('Close studio');
  await press('Layout');
  await press('2D plan');
  await expect(page.getByText('Floor plan / 2D', { exact: true })).toBeVisible();
  await press('Studio tools');
  const failedModel = '**/api/models/' + first;
  await page.route(failedModel, (route) => route.abort('failed'));
  await press('Export');
  await expect(studio.getByText(/A 3D model failed/)).toBeVisible({ timeout: 20000 });
  await expect(button('Export image', studio)).toBeDisabled();
  await page.unroute(failedModel);
  await press('Retry loading');
  await expect(button('Export image', studio)).toBeEnabled({ timeout: 25000 });
  const image = page.waitForEvent('download');
  await press('Export image');
  await (await image).saveAs('logs/design-export.png');
  const capture = await sharp('logs/design-export.png').metadata();
  assert.equal(capture.width, 1600);
  assert.equal(capture.height, 900);
  await press('Look at stop');
  await press('Use camera for stop');
  await expect(studio.getByText('Tour viewpoint saved.')).toBeVisible();
  await press('Lighting');
  assert.equal(before.lighting.sun.period, 'night');
  assert.ok(before.experience.objects.at(-1).lamp.on);
  await studio.screenshot({ path: 'logs/design-light.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const tab of ['Arrange', 'Lamps', 'Decor', 'Lighting']) {
    await press(tab);
    if (tab === 'Decor') await press('My models');
    await expect
      .poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThan(3);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await press('Close studio');
  await press('Share');
  await page.getByLabel('Exhibition title').fill('Forms in space');
  await press('Publish exhibition');
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 20000 });
  const link = await page.getByLabel('Visitor link').inputValue();
  await page.reload();
  await expect(button('Play')).toBeEnabled({ timeout: 10000 });
  assert.deepEqual(JSON.parse(JSON.stringify((await read()).experience)), before.experience);
  const guest = await browser.newContext({
    viewport: { width: 1280, height: 840 },
    reducedMotion: 'reduce',
  });
  try {
    const visitor = await guest.newPage();
    monitor(visitor);
    await visitor.goto(link);
    await expect(visitor.locator('.exhibition-grid button')).toHaveCount(3);
    await button('Enter gallery', visitor).click();
    await expect(button('Back to entrance', visitor)).toBeEnabled({ timeout: 30000 });
    const inspect = () =>
      visitor.locator('.walk-scene canvas').evaluate(async (el) => {
        const { _roots } = await import(
          '/node_modules/.cache/gallery-browser-' + location.port + '/deps/@react-three_fiber.js'
        );
        const root = _roots.get(el)?.store.getState();
        const counts = { models: 0, works: 0, shadows: 0 };
        root?.scene.traverse((o) => {
          if (o.isMesh && o.geometry.attributes.position.count === 1053) counts.models++;
          if (o.material?.map?.image?.src?.includes('/api/exhibitions/')) counts.works++;
          if (o.userData.lampId && o.castShadow && o.shadow.map) counts.shadows++;
        });
        return counts;
      });
    await expect.poll(inspect, { timeout: 25000 }).toEqual({ models: 5, works: 3, shadows: 2 });
    if (await button('Exit', visitor).isVisible()) await visitor.keyboard.press('h');
    await visitor.waitForTimeout(500);
    const shot = await visitor.screenshot({ path: 'logs/design-walk.png' });
    // A loaded texture alone doesn't prove the shader actually drew it.
    const picture = await sharp(shot)
      .extract({ left: 605, top: 405, width: 70, height: 96 })
      .removeAlpha()
      .raw()
      .toBuffer();
    let colored = 0;
    for (let i = 0; i < picture.length; i += 3) if (picture[i] > picture[i + 2] + 30) colored++;
    assert.ok(colored > 3000, 'Study 2 should appear in color on the panel');
    await visitor.keyboard.press('h');
    await expect(button('Start tour', visitor)).toBeEnabled();
    await expect(visitor.locator('.guide-map circle[fill="#c9542e"]')).toHaveCount(3);
    await visitor.mouse.click(463, 465);
    await expect(button('Close artwork', visitor)).toBeVisible();
    await expect(visitor.getByRole('heading', { name: 'Study 3', exact: true })).toBeVisible();
    await button('Close artwork', visitor).click();
    await visitor.getByLabel('Inspect artwork').selectOption({ label: 'Study 1' });
    await button('Take me there', visitor).click();
    await visitor.goto(
      link + '?work=' + before.experience.objects.find((o) => o.kind === 'easel').id,
    );
    await expect(button('Back to entrance', visitor)).toBeEnabled({ timeout: 20000 });
    assert.deepEqual(errors, []);
    console.log(
      'Verified export recovery, display tour, glass case click, private presets, mobile layout, reload, published models, links and real shadow maps.',
    );
  } finally {
    await guest.close();
  }
}
