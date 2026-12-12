import { expect } from '@playwright/test';
import assert from 'node:assert/strict';

export async function verifyArchitecture({ page, browser }) {
  const button = (name, root = page) => root.getByRole('button', { name, exact: true });
  const press = (name) => button(name).click({ timeout: 15000 });
  const studio = page.getByRole('dialog', { name: 'Studio tools' });
  const field = (name) =>
    studio.getByRole(name.includes('(') ? 'spinbutton' : 'combobox', { name, exact: true });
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
  await press('Hang Study 1');
  await press('Hang on this wall');
  await page.getByLabel('Along wall (m)', { exact: true }).fill('1.5');
  await press('Apply placement');
  await press('Studio tools');
  await press('Architecture');
  const plan = studio.getByRole('group', { name: 'Architecture plan' });
  const tap = async (x, z) => {
    const point = await plan.evaluate(
      (el, [x, z]) => {
        const pt = new DOMPoint(x, z).matrixTransform(el.getScreenCTM());
        return { x: pt.x, y: pt.y };
      },
      [x, z],
    );
    await page.mouse.click(point.x, point.y);
  };
  await tap(6.5, 4.5);
  await expect(field('Centre X (m)')).toHaveValue('6.5');
  await field('Centre X (m)').fill('6');
  await field('Radius (m)').fill('10');
  await press('Add curved wall');
  await expect(studio.getByRole('alert')).toContainText('curve inward');
  await field('Radius (m)').fill('1.5');
  await field('Finish').selectOption('clay');
  await press('Add curved wall');
  await expect(button('Update curved wall')).toBeVisible();
  await field('Sweep (°)').fill('130');
  await press('Update curved wall');
  assert.equal((await read()).architecture.curves[0].sweep, 130);
  await button('Undo', studio).click();
  await expect(field('Sweep (°)')).toHaveValue('120');
  await button('Redo', studio).click();
  await expect(field('Sweep (°)')).toHaveValue('130');
  await studio.screenshot({ path: 'logs/architecture-studio.png' });
  const firstCurve = (await read()).architecture.curves[0];
  await press('Add another');
  await expect(field('Sweep (°)')).toHaveValue('130');
  assert.equal((await read()).architecture.curves.length, 1);
  await tap(2, 4.5);
  await field('Finish').selectOption('slate');
  await press('Add curved wall');
  const pair = (await read()).architecture.curves;
  assert.equal(pair.length, 2);
  assert.deepEqual(pair[0], firstCurve);
  assert.notEqual(pair[0].id, pair[1].id);
  await field('Curved wall').selectOption(firstCurve.id);
  await field('Height (m)').fill('2.2');
  await press('Update curved wall');
  assert.deepEqual((await read()).architecture.curves[1], pair[1]);
  await press('Remove curved wall');
  assert.deepEqual((await read()).architecture.curves, [pair[1]]);
  await button('Undo', studio).click();
  assert.equal((await read()).architecture.curves.length, 2);
  await press('Window');
  await field('Wall segment').selectOption({ index: 0 });
  await press('Add window');
  await expect(studio.getByRole('alert')).toContainText('Move Study 1');
  await field('Wall segment').selectOption({ index: 1 });
  await press('Add window');
  await expect(button('Update window')).toBeVisible();
  await field('Width (m)').fill('1.9');
  await press('Update window');
  await field('Wall segment').selectOption({ index: 2 });
  await press('Add window');
  const firstPane = (await read()).walls[2].windows[0];
  await press('Add another');
  await press('Add window');
  const panes = (await read()).walls[2].windows;
  assert.equal(panes.length, 2);
  assert.deepEqual(panes[1], firstPane);
  await tap(7.5, 0);
  await expect(field('Window')).toHaveValue('1');
  await tap(6.3, 0);
  await expect(field('Window')).toHaveValue('0');
  await press('Remove window');
  assert.deepEqual((await read()).walls[2].windows, [firstPane]);
  await button('Undo', studio).click();
  await press('Courtyard');
  await press('Add courtyard');
  await expect(button('Update courtyard')).toBeVisible();
  const firstCourt = (await read()).architecture.courtyards[0];
  await press('Add another');
  await field('Surface').selectOption('stone');
  await press('Add courtyard');
  const courts = (await read()).architecture.courtyards;
  assert.equal(courts.length, 2);
  assert.deepEqual(courts[0], firstCourt);
  assert.equal(courts[1].finish, 'stone');
  await press('Glass partition');
  await field('Centre X (m)').fill('7.8');
  await field('Centre Z (m)').fill('4.5');
  await field('Direction').selectOption('z');
  await press('Add glass partition');
  await expect(button('Restore solid wall')).toBeVisible();
  await press('Restore solid wall');
  await press('Convert to glass');
  await button('Undo', studio).click();
  assert.ok(!(await read()).walls.some((w) => w.glass));
  await button('Redo', studio).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await press('Add another');
  await expect(field('Direction')).toHaveValue('z');
  await press('Add glass partition');
  assert.equal((await read()).walls.filter((w) => w.glass).length, 2);
  for (const name of ['Window', 'Courtyard', 'Glass partition', 'Curved wall']) {
    await expect(button(name).locator('.architecture-count')).toHaveText(
      name === 'Window' ? '3' : '2',
    );
    await press(name);
    assert.ok(await studio.evaluate((el) => el.scrollWidth - el.clientWidth < 3));
  }
  await studio.evaluate((el) => el.scrollTo(0, 0));
  await page.screenshot({ path: 'logs/architecture-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await studio.screenshot({ path: 'logs/multiple-studio.png' });
  await press('Close studio');
  const before = await read();
  assert.ok(before.walls.some((w) => w.glass));
  assert.equal(before.walls[1].windows[0].end, 2.5);
  await press('Layout');
  await press('2D plan');
  await expect(page.getByText('Floor plan / 2D', { exact: true })).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'logs/architecture-plan.png' });
  await press('3D view');
  await press('Share');
  await page.getByLabel('Exhibition title').fill('Open court');
  await press('Publish exhibition');
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 15000 });
  const link = await page.getByLabel('Visitor link').inputValue();
  const visitor = await browser.newContext();
  try {
    const url = new URL(link);
    const published = await (
      await visitor.request.get(url.origin + '/api/exhibitions/' + url.pathname.split('/').pop())
    ).json();
    assert.deepEqual(published.scene.architecture, before.architecture);
    assert.deepEqual(published.scene.walls, JSON.parse(JSON.stringify(before.walls)));
  } finally {
    await visitor.close();
  }
  await page.reload();
  await expect(button('Play')).toBeVisible();
  assert.deepEqual((await read()).architecture, before.architecture);
  assert.deepEqual((await read()).walls, JSON.parse(JSON.stringify(before.walls)));
  console.log(
    'Architecture creation, invalid placements, material changes, undo, mobile, 2D, save and public snapshot passed.',
  );
  await press('Play');
  await expect(button('Back to entrance')).toBeEnabled({ timeout: 25000 });
  const check = () =>
    page.evaluate(async () => {
      const { _roots } = await window.galleryTestFiber();
      const root = _roots.get(document.querySelector('.walk-scene canvas'))?.store.getState();
      if (!root) return [];
      const marks = [];
      root.scene.traverse((obj) => {
        if (obj.userData.glazing && obj.material.transparent) marks.push(obj.userData.glazing);
        for (const key of ['curve', 'courtyard', 'sky']) if (obj.userData[key]) marks.push(key);
      });
      const { Raycaster, Vector3 } = await import(
        '/node_modules/.cache/gallery-browser-' + location.port + '/deps/three.js'
      );
      const hits = (origin, direction) =>
        new Raycaster(new Vector3(...origin), new Vector3(...direction)).intersectObjects(
          root.scene.children,
          true,
        );
      const arc = hits([0, 1.3, 0], [-1, 0, 0]).find((hit) => hit.object.userData.curve);
      if (
        arc &&
        Math.abs(arc.point.x + 1.4) < 0.01 &&
        !hits([0, 1.3, 0], [1, 0, 0]).some((hit) => hit.object.userData.curve)
      )
        marks.push('arc');
      const ceiling = (x) =>
        hits([x, 1.6, 0], [0, 1, 0]).some((hit) => hit.object.userData.ceiling);
      if (ceiling(5.5) && !ceiling(0) && !ceiling(3)) marks.push('open roof');
      const north = (y) => hits([-1.5, y, -3], [0, 0, -1]).filter((h) => h.object.userData.wallId);
      if (
        north(1.3).length === 1 &&
        north(1.3)[0].object.userData.glazing === 'window' &&
        !north(0.3)[0]?.object.userData.glazing &&
        north(0.3).length
      )
        marks.push('cutout');
      return marks.sort();
    });
  await expect
    .poll(check, { timeout: 15000 })
    .toEqual([
      'arc',
      'courtyard',
      'courtyard',
      'curve',
      'curve',
      'cutout',
      'open roof',
      'partition',
      'partition',
      'sky',
      'window',
      'window',
      'window',
    ]);
  await page.screenshot({ path: 'logs/architecture-walk.png' });
  await page.keyboard.down('w');
  await page.waitForTimeout(900);
  await page.keyboard.up('w');
  await page.screenshot({ path: 'logs/architecture-detail.png' });
  await press('Exit');
  assert.deepEqual(errors, []);
  console.log(
    'Walk rendered both curves, both glass partitions, two open courtyards and three windows including two on one wall.',
  );
}
