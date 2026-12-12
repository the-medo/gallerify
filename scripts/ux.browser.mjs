import { expect } from '@playwright/test';
import assert from 'node:assert/strict';

export async function verifyUX({ page }) {
  page.setDefaultTimeout(13000);
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /webgl|shader|NaN|maximum update/i.test(m.text()))
      errors.push(m.text().slice(0, 200));
  });
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const press = (name, root = studio) => root.getByRole('button', { name, exact: true }).click();
  const field = (name) => studio.getByLabel(name, { exact: true });
  const key = (k) => page.keyboard.press(k);
  const read = () =>
    page.evaluate(async () => {
      const { useStore, gallerySetupFrom } = await import('/src/store/store.ts');
      const s = useStore.getState();
      return { ...gallerySetupFrom(s), undo: s.past.length };
    });
  const scene = () =>
    page
      .locator('.canvas-viewport canvas')
      .last()
      .evaluate(async (el) => {
        const { _roots } = await window.galleryTestFiber();
        const s = _roots.get(el)?.store.getState();
        if (!s?.controls) return {};
        const walls = new Set();
        s.scene.traverse((o) => {
          if (o.userData.wallId) walls.add(o.userData.wallId);
        });
        return {
          walls: walls.size,
          eye: s.camera.position.toArray(),
          projection: s.camera.type,
          zoom: s.camera.zoom,
          pan: el.dataset.pan,
          cursor: s.controls.dollyToCursor,
        };
      });
  const camera = () => page.locator('.camera-menu summary').click();
  const viewport = page.locator('.canvas-viewport');
  await viewport.focus();
  await key('Tab');
  await expect(page.locator('.workshop-inspector')).toBeHidden();
  await key('Tab');
  await expect(page.locator('.workshop-inspector')).toBeVisible();
  await viewport.focus();
  await expect.poll(async () => (await scene()).walls, { timeout: 16000 }).toBeGreaterThan(0);
  await page.keyboard.down('Space');
  assert.equal((await scene()).pan, 'true');
  await page.keyboard.up('Space');
  assert.equal((await scene()).pan, undefined);
  await key('?');
  await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
  await key('Escape');
  await key('Control+k');
  await page.getByLabel('Find a command').fill('Rooms');
  await key('Enter');
  await expect(studio.locator('.editor-guide')).toHaveCount(0);
  await field('Room name').fill('Pavilion');
  await key('g');
  await expect(field('Room name')).toHaveValue('Paviliong');
  await key('Backspace');
  await press('Rename room');
  assert.equal((await read()).experience.chapters[0].name, 'Pavilion');
  await press('Sage salon');
  await press('Apply Sage salon');
  await press('Isolate room');
  await expect(studio.locator('clipPath')).toHaveCount(1);
  await studio.screenshot({ path: 'logs/ux-rooms.png' });
  await press('Show entire floor');
  await field('Selected room').selectOption('2');
  await press('Preview settings');
  await press('Apply Settings');
  assert.equal((await read()).experience.interiors.length, 2);
  console.log('Keyboard navigation, room selection, naming, design and isolation passed.');
  await press('Decor');
  // Simulate the OS color chooser. Browsers do not automate the native picker.
  await page.evaluate(() => {
    window.EyeDropper = class {
      async open() {
        return { sRGBHex: '#b60c36' };
      }
    };
  });
  await press('Clay finish');
  await press('Sample Finish');
  await expect(studio.getByRole('button', { name: /Use #b60c36/ })).toBeVisible();
  await press('Pine finish');
  await expect(studio.getByRole('button', { name: /Use #43655b/ })).toBeVisible();
  const x = field('X (m)');
  await x.fill('0');
  await expect(studio.locator('[data-invalid=true]')).toBeVisible();
  await x.fill('1.5');
  await field('Z (m)').fill('3');
  await press('Place bench');
  await expect(studio.getByRole('button', { name: 'Remove bench' })).toBeVisible();
  const before = await read();
  await x.scrollIntoViewIfNeeded();
  const box = await x.boundingBox();
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + 10, { steps: 5 });
  await page.mouse.up();
  await expect(x).toHaveValue('1.7');
  assert.equal((await read()).undo, before.undo);
  await press('Apply changes');
  assert.equal((await read()).undo, before.undo + 1);
  await press('Undo');
  assert.deepEqual((await read()).experience.objects, before.experience.objects);
  await press('Rooms');
  await field('Selected room').selectOption('2');
  await press('Preview furnishings');
  await press('Apply Furnishings');
  const pair = (await read()).experience.objects;
  assert.equal(pair.length, 2);
  assert.notEqual(pair[0].id, pair[1].id);
  await press('Undo');
  assert.equal((await read()).experience.objects.length, 1);
  await press('Redo');
  await press('Arrange');
  const list = studio.locator('.arrange-list button');
  await list.first().click();
  await list.last().click({ modifiers: ['Shift'] });
  await key('Control+g');
  const grouped = (await read()).experience.objects;
  assert.ok(grouped[0].groupId && grouped[0].groupId === grouped[1].groupId);
  await key('f');
  await key('g');
  await key('ArrowDown');
  await key('Enter');
  assert.equal((await read()).experience.objects[0].z, 3.05);
  await key('Shift+R');
  assert.equal((await read()).experience.objects[0].z, 3.1);
  await key('Control+z');
  assert.equal((await read()).experience.objects[0].z, 3.05);
  await key('r');
  await key('ArrowUp');
  await key('s');
  await key('ArrowLeft');
  await key('Escape');
  await expect(studio).toBeVisible();
  await key('Control+d');
  await expect(studio.getByRole('button', { name: 'Place copies' })).toBeVisible();
  await key('Escape');
  await key('Delete');
  assert.equal((await read()).experience.objects.length, 0);
  await key('Control+z');
  assert.equal((await read()).experience.objects.length, 2);
  console.log(
    'Live numeric drafts, colors, invalid placement, room copies and Arrange shortcuts passed.',
  );
  await press('Layers');
  const layerRows = studio.locator('.layer-row:not(.layer-title)');
  await layerRows.first().getByRole('button').first().click();
  await field('Object name').fill('Walnut seat');
  await press('Rename object');
  await press('Collapse Decor');
  await expect(layerRows).toHaveCount(0);
  await field('Search layers and objects').fill('Walnut');
  await expect(layerRows).toHaveCount(1);
  await layerRows.first().getByRole('button').first().focus();
  await key('Control+c');
  await key('Control+v');
  await expect(studio.getByRole('button', { name: 'Cancel paste' })).toBeVisible();
  await press('Cancel paste');
  await press('Versions');
  await studio.locator('.session-history summary').click();
  await studio.locator('.session-history button').nth(-2).click();
  assert.equal((await read()).experience.objects[0].name, undefined);
  await studio.locator('.session-history button').last().click();
  assert.equal((await read()).experience.objects[0].name, 'Walnut seat');
  await press('Editor guide');
  await press('Next step');
  await expect(studio.locator('.editor-guide')).toContainText('2 / 5');
  await press('Skip guide');
  await press('Close studio');
  await press('Finishes', page);
  await press('Walnut boards', page);
  await press('Natural oak', page);
  await press('Reuse Walnut boards', page);
  assert.equal((await read()).floorTextureId, '2');
  await press('Dark editor theme', page);
  await expect(page.getByText('All changes saved')).toBeVisible({ timeout: 15000 });
  await page.reload();
  await expect(page.locator('.workshop[data-theme=dark]')).toBeVisible();
  assert.equal((await read()).experience.objects[0].name, 'Walnut seat');
  console.log('Layers, session timeline, guide, theme and save/reload passed.');
  await expect.poll(async () => (await scene()).walls).toBeGreaterThan(0);
  const initial = await scene();
  assert.equal(initial.cursor, true);
  await press('Dollhouse', page);
  await expect.poll(async () => (await scene()).walls).toBeLessThan(initial.walls);
  await camera();
  await page.screenshot({ path: 'logs/ux-camera.png' });
  await press('Front', page);
  await expect.poll(async () => (await scene()).projection).toBe('OrthographicCamera');
  await camera();
  await press('Top', page);
  await expect.poll(async () => (await scene()).projection).toBe('OrthographicCamera');
  await expect.poll(async () => (await scene()).eye?.[0]).toBeCloseTo(0, 1);
  await camera();
  await press('Save camera position', page);
  await press('Side', page);
  await expect.poll(async () => (await scene()).eye?.[0]).toBeGreaterThan(10);
  await camera();
  await press('Top 1', page);
  await expect.poll(async () => (await scene()).eye?.[0]).toBeCloseTo(0, 1);
  await camera();
  await press('Perspective', page);
  await expect.poll(async () => (await scene()).projection).toBe('PerspectiveCamera');
  await press('Split view', page);
  await expect(viewport.locator('canvas')).toHaveCount(2);
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'logs/ux-split.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(viewport.locator('canvas')).toHaveCount(1);
  await expect.poll(() => viewport.locator('canvas').evaluate((el) => el.clientWidth)).toBe(390);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'logs/ux-mobile.png' });
  await press('Studio tools', page);
  await press('Rooms');
  await studio.screenshot({ path: 'logs/ux-mobile-rooms.png' });
  assert.equal(await studio.evaluate((el) => el.scrollWidth > el.clientWidth + 1), false);
  // The cutout in this L would contain a second room if we clipped to a bounding box.
  await page.evaluate(async () => {
    const { useStore } = await import('/src/store/store.ts');
    const { defaultGallerySetup } = await import('/src/lib/gallery.ts');
    const setup = defaultGallerySetup();
    const outside = setup.walls.filter(
      ({ line: { start: a, end: b } }) =>
        (a.x === b.x && [0, 12].includes(a.x)) || (a.y === b.y && [0, 9].includes(a.y)),
    );
    const shape = [
      { start: { x: 6, y: 0 }, end: { x: 6, y: 6 } },
      { start: { x: 0, y: 6 }, end: { x: 6, y: 6 } },
    ];
    setup.walls = [
      ...outside,
      ...shape.map((line) => ({ ...outside[0], id: crypto.randomUUID(), line })),
    ];
    useStore.getState().applyExhibition(setup, 'Room test');
  });
  await field('Selected room').selectOption('1');
  await press('Isolate room');
  await expect(studio.locator('clipPath rect')).toHaveCount(2);
  const clipped = await studio.locator('.inside-canvas canvas').evaluate(async (el) => {
    const { _roots } = await window.galleryTestFiber();
    const state = _roots.get(el).store.getState(),
      gl = state.gl,
      render = gl.render;
    const draws = [];
    gl.render = function (scene, camera) {
      draws.push(gl.clippingPlanes.map((p) => p.constant));
      return render.call(gl, scene, camera);
    };
    state.invalidate();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    gl.render = render;
    return draws;
  });
  assert.equal(
    clipped.some((c) => c.length === 4 && Math.abs(c[0] - 0.14) < 0.001),
    true,
  );
  assert.equal(
    clipped.some((c) => c.length === 4 && Math.abs(c[0] - 6.14) < 0.001),
    true,
  );
  await studio.locator('.inside-preview').screenshot({ path: 'logs/ux-alcove.png' });
  await press('Show entire floor');
  await press('Undo');
  assert.deepEqual(errors, []);
  console.log('Dollhouse, orthographic camera, bookmarks and split/mobile views passed.');
}
