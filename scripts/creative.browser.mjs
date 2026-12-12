import { Buffer } from 'node:buffer';
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import sharp from 'sharp';

export async function verifyCreative({ page, browser }) {
  page.setDefaultTimeout(15500);
  const errors = [];
  function watch(p) {
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error' && /shader|webgl|three|NaN|maximum update/i.test(m.text()))
        errors.push(m.text().slice(0, 200));
    });
  }
  watch(page);
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const button = (name, root = studio) => root.getByRole('button', { name, exact: true });
  const press = (name, root) => button(name, root).click();
  const field = (name) =>
    [
      'Outdoor panorama',
      'Music',
      'Ambience',
      'Listening room',
      'Object sound',
      'Edit in first person',
    ].includes(name)
      ? studio.getByRole('combobox', { name, exact: true })
      : studio.getByLabel(name, { exact: true });
  const shot = async (label) => {
    await page.waitForTimeout(600);
    await studio.screenshot({ path: 'logs/creative-' + label + '.png' });
  };
  const read = () =>
    page.evaluate(async () => {
      const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
      return gallerySetupFrom(useStore.getState());
    });
  const scene = (p = page, selector = '.inside-canvas canvas') =>
    p.locator(selector).evaluate(async (el) => {
      const { _roots } = await import(
        '/node_modules/.cache/gallery-browser-' + location.port + '/deps/@react-three_fiber.js'
      );
      const s = _roots.get(el)?.store.getState().scene;
      const data = {
        flames: 0,
        weather: '',
        panorama: '',
        sun: 0,
        frame: 0,
        fog: s?.fog?.density,
        items: 0,
      };
      s?.traverse((o) => {
        if (o.userData.flame) {
          data.flames++;
          data.frame = o.scale.y;
        }
        if (o.userData.weather) data.weather = o.userData.weather;
        if (o.userData.furnishing) data.items++;
        if (o.userData.panorama) data.panorama = o.userData.panorama;
        if (o.name === 'Sun') data.sun = o.position.x;
      });
      return data;
    });
  const start = page.url();
  const upload = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="800"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#2986ad"/><stop offset="0.5" stop-color="#ffbb88"/><stop offset="1" stop-color="#125478"/></linearGradient></defs><rect width="1600" height="800" fill="url(#sky)"/><circle cx="410" cy="320" r="44" fill="#ffedb9"/><path d="M0 400L155 303 340 422 609 280 812 420 901 371 1070 430 1200 290 1500 405 1600 400V800H0Z" fill="#386977"/><path d="M0 425 Q180 340 427 425 T893 425 T1300 425 L1600 390V800H0Z" fill="#24434b"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  await page
    .getByLabel('Upload artwork')
    .setInputFiles({ name: 'Highland sky.png', mimeType: 'image/png', buffer: upload });
  await expect(button('Hang Highland sky', page)).toBeEnabled({ timeout: 20000 });
  await press('Hang Study 1', page);
  await press('Hang on this wall', page);
  await page.getByLabel('Along wall (m)', { exact: true }).fill('6');
  await press('Apply placement', page);
  await press('Studio tools', page);
  await press('Atmosphere');
  await field('Outdoor panorama').selectOption({ label: 'Highland sky' });
  await press('Snow');
  await field('Fog').press('ArrowRight');
  await field('Day and night cycle').check();
  await field('Full day').press('Home');
  await expect.poll(async () => (await scene()).panorama, { timeout: 15000 }).not.toBe('');
  const sky = await scene();
  assert.equal(sky.weather, 'snow');
  assert.ok(sky.fog > 0);
  await expect.poll(async () => (await scene()).sun).not.toEqual(sky.sun);
  await shot('sky');
  await press('Rain');
  await expect.poll(async () => (await scene()).weather).toBe('rain');
  await press('Apply atmosphere');
  await press('Room audio');
  await field('Music').selectOption('harp');
  await field('Ambience').selectOption('sea');
  await press('Audition');
  await press('Mute');
  await press('Apply room mix');
  await field('Listening room').selectOption('1');
  await field('Music').selectOption('piano');
  await field('Ambience').selectOption('rain');
  await press('Apply room mix');
  assert.equal((await read()).experience.roomAudio.length, 2);
  console.log('Panorama, fog, snow, rain, moving sun, audition and two room mixes passed.');
  await press('Decor');
  await field('Find a model').fill('chair');
  await expect(button('Lounge chair')).toBeVisible();
  await field('Find a model').clear();
  await press('Fireside');
  const fire = button('Fireplace');
  await expect(fire.locator('img')).toBeVisible({ timeout: 20000 });
  await shot('shelf');
  const plan = field('Position on plan');
  const drop = async (name, x, z) => {
    const targetPosition = await plan.evaluate(
      (el, [x, z]) => {
        const p = new DOMPoint(x, z).matrixTransform(el.getScreenCTM());
        const b = el.getBoundingClientRect();
        return { x: p.x - b.left, y: p.y - b.top };
      },
      [x, z],
    );
    await button(name).dragTo(plan, { targetPosition });
  };
  await drop('Fireplace', 6, 3.8);
  await expect(button('Remove fireplace')).toBeVisible();
  await expect(field('Object sound')).toHaveValue('fire');
  const fireplace = await scene(page, '.model-preview canvas');
  assert.ok(fireplace.flames > 3);
  await expect
    .poll(async () => (await scene(page, '.model-preview canvas')).frame)
    .not.toBe(fireplace.frame);
  await drop('Candles', 7.4, 4.1);
  await expect(button('Remove candles')).toBeVisible();
  await press('Layers');
  await press('Select all');
  await field('Layer name').fill('Hearth');
  await press('Move to layer');
  await press('Lock Hearth layer');
  await press('Hide Hearth layer');
  assert.ok((await read()).experience.objects.every((o) => o.locked && o.hidden));
  await press('Show Hearth layer');
  await press('Unlock Hearth layer');
  await press('Copy · 2');
  await shot('layers');
  await press('Versions');
  await field('Version name').fill('By the fire');
  await press('Save version');
  await expect(studio.getByText('Saved a named version.')).toBeVisible({ timeout: 16000 });
  console.log(
    'Drag-and-drop, flames, layer visibility and locks, clipboard and named save passed.',
  );
  await press('First person');
  await expect
    .poll(async () => (await scene(page, '.walk-stage canvas')).items, { timeout: 18000 })
    .toBe(2);
  await field('Edit in first person').selectOption({ index: 1 });
  await press('Rotate +15°');
  assert.equal((await read()).experience.objects[0].angle, 15);
  await shot('walk-edit');
  await press('Versions');
  await studio
    .getByRole('button', { name: /By the fire/ })
    .first()
    .click();
  await shot('versions');
  await press('Restore version');
  await expect(studio.getByText(/restored to your draft/)).toBeVisible();
  assert.equal((await read()).experience.objects[0].angle, undefined);
  await press('Undo');
  assert.equal((await read()).experience.objects[0].angle, 15);
  await press('Redo');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ['Versions', 'Layers', 'First person', 'Atmosphere', 'Decor']) {
    await press(name);
    if (name === 'Atmosphere') await shot('mobile');
    await expect
      .poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThan(3);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  console.log('First-person changes, version restore, undo, redo and mobile widths passed.');
  await press('Close studio');
  await press('Share', page);
  await page.getByLabel('Exhibition title').fill('Mountain retreat');
  await press('Publish exhibition', page);
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 20000 });
  const link = await page.getByLabel('Visitor link').inputValue();
  const guest = await browser.newContext({ viewport: { width: 1376, height: 900 } });
  try {
    const visitor = await guest.newPage();
    watch(visitor);
    await visitor.goto(link);
    await expect(visitor.getByText('Highland sky', { exact: true })).toHaveCount(0);
    await press('Enter gallery', visitor);
    await expect(button('Back to entrance', visitor)).toBeEnabled({ timeout: 24000 });
    const inspect = () => scene(visitor, '.walk-scene canvas');
    await expect
      .poll(async () => (await inspect()).panorama, { timeout: 20000 })
      .toBe(sky.panorama);
    const data = await inspect();
    assert.equal(data.flames, 14);
    assert.equal(data.weather, 'rain');
    await press('Play sound', visitor);
    await press('Mute', visitor);
    await visitor.screenshot({ path: 'logs/creative-visitor.png' });
  } finally {
    await guest.close();
  }
  console.log('Signed-out panorama, weather, fire, candlelight and audio passed.');
  await page.goto(new URL('/', start).href);
  await press('New gallery', page);
  await press('Studio tools', page);
  await press('Layers');
  await press('Paste · 2');
  await press('Place copies');
  assert.equal((await read()).experience.objects.length, 2);
  await press('Floor plan');
  await press('Import image');
  const png = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450"><rect width="600" height="450" fill="white"/><path d="M35 345H251M352 345H566" stroke="black" stroke-width="8"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  await field('Plan image').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: png });
  await expect(button('Import 2 walls')).toBeVisible();
  await shot('trace');
  const n = (await read()).walls.length;
  await press('Import 2 walls');
  assert.equal((await read()).walls.length, n + 2);
  await press('Undo');
  assert.equal((await read()).walls.length, n);
  assert.deepEqual(errors, []);
  console.log('Cross-gallery paste, plan detection, import, undo and error checks passed.');
}
