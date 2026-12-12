import { expect } from '@playwright/test';
import assert from 'node:assert/strict';

export async function verifyAdvanced({ page, browser }) {
  const btn = (name, p = page) => p.getByRole('button', { name, exact: true });
  const press = async (name) => btn(name).click({ timeout: 15000 });
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const data = () =>
    page.evaluate(async () => {
      const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
      return gallerySetupFrom(useStore.getState());
    });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /Shader|WebGL|THREE|program/i.test(m.text())) {
      errors.push(m.text());
      console.log(m.text().slice(0, 800));
    }
  });
  await press('Studio tools');
  await press('Generate');
  for (const group of ['theme', 'color']) {
    await studio.getByLabel('Group artworks').selectOption(group);
    await press('Preview exhibition');
    await expect(studio.locator('.curated-rooms')).toContainText('10 clear views', {
      timeout: 15000,
    });
    await expect(studio.locator('.curated-rooms>div')).toHaveCount(2);
  }
  await press('Apply exhibition');
  const generated = await data();
  assert.ok(generated.experience.objects.length > 0 && generated.tour.length === 10);
  await press('Studio tools');
  await press('Lighting');
  await press('Night');
  await studio.getByLabel('Direction', { exact: true }).press('Home');
  await studio.getByLabel('Room brightness').press('ArrowLeft');
  await studio.getByLabel('Room lighting').selectOption('1');
  await studio.getByLabel('Cool to warm').press('End');
  await studio.getByLabel('Spotlight power').press('ArrowRight');
  await page.waitForTimeout(1000);
  await studio.screenshot({ path: 'logs/advanced-lighting.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await studio.evaluate((el) => el.scrollWidth - el.clientWidth < 3));
  await studio.screenshot({ path: 'logs/advanced-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await press('Apply lighting');
  await press('Close studio');
  const before = await data();
  assert.equal(before.lighting.sun.period, 'night');
  assert.equal(before.lighting.sun.direction, 0);
  assert.notEqual(before.lighting.rooms[0].brightness, generated.lighting.rooms[0].brightness);
  assert.equal(before.lighting.rooms[1].warmth, 1);
  assert.ok(
    before.placements.some(
      (p, i) => p.spotlight?.intensity !== generated.placements[i].spotlight?.intensity,
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    'Both curation modes, furnishing, room exposure, shadows and spotlight preview passed.',
  );
  await press('Edit in 3D');
  await page.getByLabel('Focus artwork').selectOption({ index: 1 });
  const canvas = page.locator('.canvas-viewport canvas');
  await canvas.scrollIntoViewIfNeeded();
  const locate = (kind) =>
    page.evaluate(async (kind) => {
      const { _roots } = await window.galleryTestFiber();
      const canvas = document.querySelector('.canvas-viewport canvas');
      const root = _roots.get(canvas).store.getState(),
        rect = canvas.getBoundingClientRect();
      const { useStore } = await import('/src/store/store.ts');
      const id = useStore.getState().selectedPlacementId;
      let pos;
      root.scene.traverse((obj) => {
        if (pos) return;
        if (kind === 'art' && obj.userData.placement !== id) return;
        if (kind === 'resize' && !obj.userData.resize) return;
        if (
          kind === 'bench' &&
          obj.userData.furnishing !==
            useStore.getState().experience.objects.find((o) => o.kind === 'bench')?.id
        )
          return;
        const p = obj.getWorldPosition(root.camera.position.clone());
        if (kind === 'bench') p.y = 0.43;
        p.project(root.camera);
        pos = {
          x: rect.left + ((p.x + 1) * rect.width) / 2,
          y: rect.top + ((1 - p.y) * rect.height) / 2,
          cx: p.x,
          cy: p.y,
        };
      });
      return pos;
    }, kind);
  const drag = async (kind, x, y) => {
    const start = await locate(kind);
    assert.ok(start && Math.abs(start.cx) < 1 && Math.abs(start.cy) < 1, kind + ' in view');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + x, start.y + y, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(200);
  };
  await expect
    .poll(async () => Math.abs((await locate('art'))?.cx), { timeout: 10000 })
    .toBeLessThan(0.02);
  await drag('art', 86, -16);
  const moved = await data();
  assert.notEqual(moved.placements[0].u, before.placements[0].u);
  assert.notEqual(moved.tour[0].anchor, before.tour[0].anchor);
  await drag('resize', -34, 30);
  const resized = await data();
  assert.ok(resized.placements[0].width > before.placements[0].width);
  await page.screenshot({ path: 'logs/advanced-arrange.png' });
  await press('Undo');
  assert.deepEqual((await data()).placements, moved.placements);
  await press('Redo');
  await press('Overview');
  await page.waitForTimeout(600);
  await drag('bench', 15, -3);
  assert.notDeepEqual((await data()).experience.objects, before.experience.objects);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('Focus artwork').selectOption({ index: 1 });
  await canvas.scrollIntoViewIfNeeded();
  await expect
    .poll(async () => Math.abs((await locate('art'))?.cx), { timeout: 10000 })
    .toBeLessThan(0.02);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const { x, y } = await locate('art');
    const touch = (type, dx = 0) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y }],
      });
    await touch('touchStart');
    await touch('touchMove', -40);
    await touch('touchEnd');
    await expect
      .poll(async () => (await data()).placements[0].u)
      .not.toEqual(resized.placements[0].u);
    await page.screenshot({ path: 'logs/advanced-touch.png' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  } finally {
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await cdp.detach();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await press('Done editing');
  console.log(
    'Moved artwork by mouse and touch, resized its frame, updated its stop, checked undo and redo, and dragged a bench.',
  );
  const saved = await data();
  if (await btn('Save').isEnabled()) await press('Save');
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(btn('Play')).toBeEnabled();
  assert.deepEqual(JSON.parse(JSON.stringify(await data())), JSON.parse(JSON.stringify(saved)));
  await press('Play');
  await expect(btn('Start tour')).toBeEnabled({ timeout: 30000 });
  if (await page.evaluate(() => document.fullscreenEnabled)) {
    await press('Fullscreen');
    await expect(btn('Exit fullscreen')).toBeVisible();
    await press('Exit fullscreen');
  }
  await page.getByLabel('Reduced motion').check();
  await press('Start tour');
  await expect(page.locator('.cinema-caption')).toBeVisible({ timeout: 9000 });
  await expect(page.locator('.walk-overlay')).toBeHidden();
  await page.screenshot({ path: 'logs/advanced-cinema.png' });
  await page.mouse.move(11, 12);
  await press('Pause tour');
  await press('Exit tour');
  await press('Exit');
  await press('Share');
  await page.getByLabel('Exhibition title').fill('Light studies');
  await press('Publish exhibition');
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 20000 });
  const guest = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  try {
    const mobile = await guest.newPage();
    const link = await page.getByLabel('Visitor link').inputValue();
    const response = mobile.waitForResponse(
      (r) => r.url().includes('/api/exhibitions/') && r.request().resourceType() === 'fetch',
    );
    await mobile.goto(link);
    const snapshot = await (await response).json();
    assert.deepEqual(snapshot.scene.lighting, saved.lighting);
    await btn('Enter gallery', mobile).tap();
    await expect(btn('Start tour', mobile)).toBeEnabled({ timeout: 30000 });
    await btn('Start tour', mobile).tap();
    await expect(mobile.locator('.cinema-caption')).toBeVisible({ timeout: 9000 });
    await mobile.screenshot({ path: 'logs/advanced-visitor.png' });
    await btn('Show controls', mobile).tap();
    await btn('Pause tour', mobile).tap();
    await btn('Exit', mobile).tap();
  } finally {
    await guest.close();
  }
  assert.deepEqual(errors, []);
  console.log('Save, reload, fullscreen, cinematic controls and anonymous mobile playback passed.');
}
