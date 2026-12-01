import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect } from '@playwright/test';
import sharp from 'sharp';

export async function verifyStudio({ page, browser, origin }) {
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const tab = async (name) => button(name, studio).click();
  const open = async () => button('Studio tools').click();
  const store = () =>
    page.evaluate(async () => {
      const { gallerySetupFrom, useStore } = await import('/src/store/store.ts');
      return gallerySetupFrom(useStore.getState());
    });
  await open();
  await tab('Auto hang');
  await tab('Preview hanging');
  await expect(studio.getByText('10 placements proposed.')).toBeVisible({ timeout: 30000 });
  assert.equal((await store()).placements.length, 0);
  await studio.getByLabel('Spacing').selectOption('0.4');
  await expect(button('Accept arrangement', studio)).toBeDisabled();
  await studio.getByLabel('Spacing').selectOption('0.22');
  await tab('Preview hanging');
  await tab('Accept arrangement');
  assert.equal((await store()).placements.length, 10);
  await tab('Undo');
  assert.equal((await store()).placements.length, 0);
  await tab('Redo');
  assert.equal((await store()).placements.length, 10);
  await tab('Wall view');
  await tab('Select all on face');
  await studio.getByLabel('Frame', { exact: true }).selectOption('wood');
  await tab('Apply frame');
  assert.ok((await store()).placements.some((p) => p.frame?.style === 'wood'));
  await tab('Equal gaps');
  const before = await store();
  const first = studio.locator('.wall-piece').first();
  await first.focus();
  await page.keyboard.press('ArrowDown');
  assert.ok(
    (await store()).placements.some((p, i) => p.elevation !== before.placements[i].elevation),
  );
  await tab('Undo');
  assert.deepEqual((await store()).placements, before.placements);
  const bounds = await first.boundingBox();
  const oldY = (await store()).placements[0].elevation;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 + 8, {
    steps: 6,
  });
  await page.mouse.up();
  assert.notEqual((await store()).placements[0].elevation, oldY);
  await tab('Undo');
  assert.equal((await store()).placements[0].elevation, oldY);
  await tab('Floor plan');
  await tab('Draw wall');
  for (const [name, value] of [
    ['start x (m)', '1'],
    ['start y (m)', '1'],
    ['end x (m)', '4'],
    ['end y (m)', '1'],
  ])
    await studio.getByLabel(name, { exact: true }).fill(value);
  await tab('Add doorway');
  await tab('Apply wall');
  const added = (await store()).walls.find((w) => w.openings?.length);
  assert.ok(added);
  await studio.getByLabel('Wall height (m)', { exact: true }).fill('3');
  await tab('Apply wall');
  assert.equal((await store()).walls.find((w) => w.id === added.id).height, 3);
  await studio.getByLabel('Mood').selectOption('warm');
  await tab('Apply lighting');
  await tab('Apply finish');
  assert.ok((await store()).walls.find((w) => w.id === added.id).front?.color);
  await tab('Tour');
  await tab('Add stop');
  await studio.getByLabel('Artwork stop').selectOption({ index: 1 });
  await tab('Add stop');
  await studio.getByLabel('Caption', { exact: true }).first().fill('Opening study');
  await studio.getByLabel('Seconds', { exact: true }).first().fill('1');
  await button('Save stop', studio).first().click();
  await tab('Export');
  await expect(button('Export image', studio)).toBeEnabled({ timeout: 30000 });
  await tab('Look at stop');
  await tab('Use camera for stop');
  await studio.getByLabel('View name').fill('Opening view');
  await tab('Save viewpoint');
  await studio.getByLabel('Composition').selectOption('Square');
  const downloadEvent = page.waitForEvent('download');
  await tab('Export image');
  const image = await downloadEvent,
    dir = resolve('logs');
  await mkdir(dir, { recursive: true });
  const still = resolve(dir, 'studio-square.png');
  await image.saveAs(still);
  const meta = await sharp(still).metadata();
  assert.deepEqual([meta.width, meta.height], [1200, 1200]);
  const stats = await sharp(still).stats();
  assert.ok(stats.channels[0].stdev > 12, 'Image must contain visible scene content.');
  await tab('Use as exhibition cover');
  await expect(studio.getByText(/Cover saved to draft/)).toBeVisible();
  const record = studio.getByRole('button', { name: /Record tour/ });
  await record.click();
  await tab('Cancel recording');
  await expect(studio.getByText(/Recording cancelled/)).toBeVisible();
  const recordingEvent = page.waitForEvent('download', { timeout: 90000 });
  await record.click();
  const clip = await recordingEvent;
  const file = resolve(dir, 'studio-tour.' + clip.suggestedFilename().split('.').pop());
  await clip.saveAs(file);
  assert.ok((await readFile(file)).byteLength > 10000);
  console.log(
    'Verified ten-work proposal, undo/redo, framed wall alignment, custom wall/doorway, lighting, tour authoring, cover, square PNG and recorded tour.',
  );
  await tab('Close studio');
  await button('Share').click();
  await page.getByLabel('Exhibition title').fill('Studio exhibition');
  await button('Publish exhibition').click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 30000 });
  const link = await page.getByLabel('Visitor link').inputValue(),
    slug = new URL(link).pathname.split('/').pop();
  const guest = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const visitor = await guest.newPage();
    const data = await (await guest.request.get(origin + '/api/exhibitions/' + slug)).json();
    assert.equal(data.scene.lighting.mood, 'warm');
    assert.equal(data.scene.tour.length, 2);
    assert.ok(data.scene.coverId);
    assert.ok(!data.scene.cover && !data.scene.viewpoints);
    await visitor.goto(link);
    await button('Enter gallery', visitor).tap();
    await expect(button('Start tour', visitor)).toBeEnabled({ timeout: 30000 });
    await visitor.getByLabel('Reduced motion').check();
    await button('Start tour', visitor).tap();
    await button('Pause tour', visitor).tap();
    await button('Resume tour', visitor).tap();
    await button('Next stop', visitor).tap();
    await visitor.getByLabel('Inspect artwork', { exact: true }).selectOption({ index: 1 });
    await button('Close artwork', visitor).tap();
    await expect(button('Resume tour', visitor)).toBeVisible();
    await button('Exit tour', visitor).tap();
    await button('Walk forward', visitor).tap();
    await button('Exit', visitor).tap();
  } finally {
    await guest.close();
  }
  await page.addInitScript(() =>
    Object.defineProperty(window, 'MediaRecorder', { value: undefined, configurable: true }),
  );
  await page.reload();
  await open();
  await tab('Export');
  await expect(studio.getByText('Video recording is unavailable in this browser.')).toBeVisible();
  const brokenMedia = '**/api/exhibitions/*/media/*/*/scene';
  await page.route(brokenMedia, (r) => r.abort('failed'));
  await studio.getByLabel('Export source').selectOption('live');
  await expect(studio.getByText(/An artwork image failed to load/)).toBeVisible();
  await expect(button('Export image', studio)).toBeDisabled();
  await page.unroute(brokenMedia);
  await tab('Retry loading');
  await expect(button('Export image', studio)).toBeEnabled({ timeout: 30000 });
  await studio.getByLabel('Image format').selectOption('image/jpeg');
  await studio.getByLabel('Composition').selectOption('Portrait');
  const jpegEvent = page.waitForEvent('download');
  await tab('Export image');
  const jpeg = await jpegEvent;
  assert.match(jpeg.suggestedFilename(), /-published\.jpg$/);
  const portrait = resolve(dir, 'studio-published.jpg');
  await jpeg.saveAs(portrait);
  const portraitMeta = await sharp(portrait).metadata();
  assert.deepEqual(
    [portraitMeta.format, portraitMeta.width, portraitMeta.height],
    ['jpeg', 1080, 1440],
  );
  await tab('Close studio');
  console.log(
    'Verified saved scene reload, published export source, media failure recovery, still-only support and guest tour playback on touch.',
  );

  const galleryId = new URL(page.url()).pathname.split('/').pop(),
    api = origin + '/api/galleries/' + galleryId;
  let committed, release;
  const written = new Promise((resolve) => {
      committed = resolve;
    }),
    hold = new Promise((resolve) => {
      release = resolve;
    });
  await page.route(api, async (r) => {
    if (r.request().method() !== 'PUT') return r.continue();
    const response = await r.fetch();
    committed();
    await hold;
    await r.fulfill({ response });
  });
  await open();
  await tab('Floor plan');
  await studio.getByLabel('Mood').selectOption('dramatic');
  await tab('Apply lighting');
  await tab('Close studio');
  await button('Save').click();
  await written;
  await button('Undo').click();
  release();
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await page.unroute(api);
  await button('Save').click();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  const latest = await (await page.request.get(api)).json();
  assert.equal(latest.setup.lighting.mood, 'warm');
  assert.ok(
    (
      await page.request.put(api, {
        headers: { Origin: origin },
        data: { name: 'Another tab', revision: latest.revision, setup: latest.setup },
      })
    ).ok(),
  );
  await page.getByLabel('Gallery name').fill('Recovered studio');
  await button('Save').click();
  await expect(button('Save a separate copy')).toBeVisible();
  await button('Save a separate copy').click();
  await expect(page.getByLabel('Gallery name')).toHaveValue('Recovered studio (copy)');
  assert.notEqual(new URL(page.url()).pathname.split('/').pop(), galleryId);
  assert.equal((await (await page.request.get(api)).json()).name, 'Another tab');
  console.log(
    'Verified a late save response preserves undo, and a conflicted draft can be saved into a separate gallery.',
  );
  await open();
  await tab('Floor plan');
  await tab('Place entrance');
  const click = await studio.locator('svg.floor-map').evaluate((svg) => {
    const pt = new DOMPoint(2, 1.75).matrixTransform(svg.getScreenCTM());
    return { x: pt.x, y: pt.y };
  });
  await page.mouse.click(click.x, click.y);
  assert.ok((await store()).entrance);
  await tab('Close studio');
  await button('Play').click();
  await expect(button('Back to entrance')).toBeEnabled({ timeout: 30000 });
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(
      async () => {
        const { _roots } = await window.galleryTestFiber();
        const root = _roots.get(document.querySelector('.walk-scene canvas')).store.getState();
        return root.camera.position.z < -3.85;
      },
      undefined,
      { timeout: 5000 },
    );
  } finally {
    await page.keyboard.up('w');
  }
  await button('Exit').click();
  const touch = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const mobile = await touch.newPage();
    await mobile.goto(page.url());
    await button('Studio tools', mobile).tap();
    const d = mobile.getByRole('dialog', { name: 'Studio tools' });
    await d.getByLabel('Select several').check();
    const pieces = d.locator('.wall-piece');
    await pieces.nth(0).tap();
    await pieces.nth(1).tap();
    await expect(d.getByText(/2 selected/)).toBeVisible();
    await d.getByLabel('Frame', { exact: true }).selectOption('white');
    await button('Apply frame', d).tap();
    await button('Undo', d).tap();
    assert.equal(
      await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
  } finally {
    await touch.close();
  }
  console.log(
    'Verified a grouped drag, walked through the new doorway, and edited a multi-selection on a touch viewport.',
  );
}
