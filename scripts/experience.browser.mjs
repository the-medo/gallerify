import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

export async function verifyExperience({ page, browser, origin }) {
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const press = (name) => button(name, studio).click({ timeout: 8000 });
  const doc = () =>
    page.evaluate(async () => {
      const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
      return gallerySetupFrom(useStore.getState());
    });
  await button('Studio tools').click();
  await press('Generate');
  await studio.getByRole('button', { name: /Classical salon/ }).click();
  await press('Preview exhibition');
  await expect(studio.getByText(/10 works · 10 stops/)).toBeVisible();
  assert.equal((await doc()).placements.length, 0);
  await expect
    .poll(
      () =>
        studio.locator('.hang-preview canvas').evaluate(async (el) => {
          const { _roots } = await window.galleryTestFiber();
          let count = 0;
          _roots
            .get(el)
            ?.store.getState()
            .scene.traverse((o) => {
              if (o.material?.map?.image?.src?.includes('/api/artworks/')) count++;
            });
          return count;
        }),
      { timeout: 20000 },
    )
    .toBe(10);
  await studio.screenshot({ path: 'logs/experience-generation.png' });
  await press('Apply exhibition');
  await button('Undo').click();
  assert.equal((await doc()).placements.length, 0);
  await button('Redo').click();
  assert.equal((await doc()).placements.length, 10);
  await button('Studio tools').click();
  await press('Story');
  await studio.getByLabel('Artist credit').fill('Nora Hill');
  await studio.getByLabel('Artist signature').fill('Nora');
  await studio.getByLabel('Entrance introduction').fill('Welcome to a study of light and shape.');
  await press('Apply exhibition text');
  await studio.getByLabel('Room name').fill('First light');
  await studio.getByLabel('Description', { exact: true }).fill('Ten playful experiments.');
  await studio.getByLabel('Quotation').fill('In the morning light');
  await press('Save chapter');
  await studio.screenshot({ path: 'logs/experience-story.png' });
  await press('Decor');
  await studio.getByLabel('Ceiling').selectOption('skylight');
  await studio.getByLabel('Soundscape').selectOption('piano');
  await studio.getByLabel('Landscape panels').check();

  await press('Place bench');
  await expect(button('Remove bench', studio)).toBeVisible();
  await press('Rotate 90°');
  assert.equal((await doc()).experience.objects[0].rotated, true);
  await studio.getByRole('button', { name: /^plant$/i }).click();
  await studio.getByLabel('X (m)').fill('4.6');
  await studio.getByLabel('Z (m)').fill('3');
  await press('Place plant');
  await expect(button('Remove plant', studio)).toBeVisible();
  await studio.screenshot({ path: 'logs/experience-decor.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const tab of ['Decor', 'Story', 'Generate']) {
    await press(tab);
    await expect
      .poll(() => studio.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThan(3);
    await studio.screenshot({ path: 'logs/experience-' + tab + '-mobile.png' });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await press('Close studio');
  const before = await doc();
  assert.equal(before.experience.objects.length, 2);
  assert.equal(before.experience.chapters.length, 1);
  await button('Share').click();
  await page.getByLabel('Exhibition title').fill('Light and shape');
  await button('Publish exhibition').click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 15000 });
  const link = await page.getByLabel('Visitor link').inputValue();
  const slug = new URL(link).pathname.split('/').pop();
  await page.reload();
  await expect(button('Play')).toBeVisible();
  assert.deepEqual((await doc()).experience, before.experience);
  const camera = () =>
    page.evaluate(async () => {
      const { _roots } = await window.galleryTestFiber();
      const camera = _roots
        .get(document.querySelector('.walk-scene canvas'))
        .store.getState().camera;
      return camera.position.toArray();
    });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button('Play').click();
  await expect(button('Start tour')).toBeEnabled({ timeout: 25000 });
  await button('Play soft keys').click();
  await button('Mute').click();
  await button('Guide').click();
  await expect(page.locator('.chapter-text')).toContainText('Ten playful experiments.');
  await button('Guide').click();
  await page.screenshot({ path: 'logs/experience-walk.png' });
  const walk = page.getByRole('dialog', { name: 'Untitled gallery' });
  const beforeWalk = await camera();
  const floorSpot = await page.evaluate(async () => {
    const canvas = document.querySelector('.walk-scene canvas');
    const { _roots } = await window.galleryTestFiber();
    const { navigation } = await import('/src/utils/navigation.ts');
    const { gallerySetupFrom, useStore } = await import('/src/store/store.ts');
    const nav = navigation(gallerySetupFrom(useStore.getState()));
    const root = _roots.get(canvas).store.getState(),
      rect = canvas.getBoundingClientRect();
    for (let y = rect.height - 110; y > rect.height / 2; y -= 16)
      for (let x = 80; x < rect.width - 80; x += 24) {
        if (document.elementFromPoint(x, y) !== canvas) continue;
        root.raycaster.setFromCamera(
          root.pointer.clone().set((2 * x) / rect.width - 1, 1 - (2 * y) / rect.height),
          root.camera,
        );
        const hit = root.raycaster.intersectObjects(root.scene.children, true)[0];
        if (
          hit?.object.material?.map?.image?.src?.includes('/textures/floor/') &&
          nav.reachable(hit.point)
        )
          return { x, y };
      }
    throw Error('Could not find a reachable floor spot.');
  });
  await page.mouse.click(floorSpot.x, floorSpot.y);
  await expect.poll(camera, { timeout: 10000 }).not.toEqual(beforeWalk);
  await button('Back to entrance').click();
  await expect.poll(camera).toEqual(beforeWalk);
  await page.locator('.guide-map circle').first().click({ force: true });
  await expect.poll(camera, { timeout: 10000 }).not.toEqual(beforeWalk);
  await page.screenshot({ path: 'logs/experience-labels.png' });
  await button('Labels', walk).click();
  await expect(button('Labels', walk)).toHaveAttribute('aria-pressed', 'false');
  await button('Back to entrance').click();
  await expect.poll(camera).toEqual(beforeWalk);
  await walk.getByLabel('Inspect artwork').selectOption(before.placements[0].artworkId);
  await button('Take me there').click();
  await expect.poll(camera).not.toEqual(beforeWalk);
  const viewpoint = await camera();
  await button('Exit', walk).click();
  const guest = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  try {
    const published = await (await guest.request.get(origin + '/api/exhibitions/' + slug)).json();
    assert.deepEqual(published.scene.experience, before.experience);
    const visitor = await guest.newPage();
    const failures = [];
    visitor.on('pageerror', (err) => failures.push(err.message));
    await visitor.goto(link);
    await visitor.locator('.exhibition-grid button').first().tap();
    await button('Copy artwork link', visitor).tap();
    await expect(visitor.getByText('Artwork link copied.')).toBeVisible();
    const copied = await visitor.evaluate(() => navigator.clipboard.readText());
    assert.equal(copied, link + '?work=' + before.placements[0].id);
    await visitor.goto(copied);
    await expect(button('Start tour', visitor)).toBeEnabled({ timeout: 25000 });

    await expect
      .poll(
        () =>
          visitor.locator('.walk-scene canvas').evaluate(async (el) => {
            const { _roots } = await import(
              '/node_modules/.cache/gallery-browser-' +
                location.port +
                '/deps/@react-three_fiber.js'
            );
            return _roots
              .get(el)
              .store.getState()
              .camera.position.toArray()
              .map((x) => (Math.abs(x) < 1e-10 ? 0 : Number(x.toFixed(7))));
          }),
        { timeout: 15000 },
      )
      .toEqual(viewpoint.map((x) => Number(x.toFixed(7)) || 0));
    await visitor.screenshot({ path: 'logs/experience-link-mobile.png' });
    await button('Map', visitor).tap();
    await expect(visitor.locator('.guide-map')).toBeVisible();
    await visitor.screenshot({ path: 'logs/experience-map-mobile.png' });
    await button('Exit', visitor).tap();
    await visitor.goto(link + '?work=missing');
    await expect(visitor.getByText(/no longer on display/)).toBeVisible();
    await visitor.addInitScript(() => {
      const previous = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.startsWith('webgl') ? null : previous.call(this, type, ...args);
      };
    });
    await visitor.goto(copied);
    await expect(visitor.getByRole('dialog')).toBeVisible();
    await expect(visitor.locator('.art-inspection h2')).toHaveText(published.artworks[0].title);
    await expect(button('Copy artwork link', visitor)).toBeVisible();
    await expect(button('Take me there', visitor)).toHaveCount(0);
    assert.deepEqual(failures, []);
  } finally {
    await guest.close();
  }
  console.log(
    'Verified generation, undo, room copy, furniture, audio controls, save/reload, public snapshot, minimap, take me there and artwork links on touch.',
  );
}
