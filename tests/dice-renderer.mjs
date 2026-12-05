import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const site = createServer(async (request, response) => {
  const file = new URL(request.url, 'http://localhost').pathname.slice(1);
  if (!file) {
    return response.setHeader('Content-Type', 'text/html').end(
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<link rel="stylesheet" href="./style.css"><link rel="stylesheet" href="./dice-table.css">' +
      '<main id="app"><div id="desk"></div></main>');
  }
  if (!/^(style\.css|dice-[a-z]+\.js|dice-table\.css)$/.test(file)) return response.writeHead(404).end();
  try {
    const contents = await readFile(new URL('../' + file, import.meta.url));
    response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/css').end(contents);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));

async function open(width, motion, noWebGL = false) {
  const context = await browser.newContext({ viewport: { width, height: 760 }, hasTouch: true, reducedMotion: motion });
  const page = await context.newPage();
  if (noWebGL) {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        return type.startsWith('webgl') ? null : getContext.call(this, type, options);
      };
    });
  }
  await page.goto('http://127.0.0.1:' + site.address().port + '/');
  await page.evaluate(async () => {
    const { mountDiceTable } = await import('./dice-table.js');
    window.actions = [];
    window.widget = mountDiceTable(document.querySelector('#desk'), {
      onThrow: () => window.actions.push('roll'),
      onSelect: index => window.actions.push(index),
      onRollingChange: rolling => window.actions.push(rolling),
    });
  });
  return page;
}

const base = { dice: [1, 3, 5, 2, 4], held: [false, true, false, false, false], turnId: 'turn',
  version: 1, rollId: 'first', canRoll: true, canHold: true, rollsRemaining: 2 };
const display = (page, state) => page.evaluate(data => window.widget.render(data), state);
const dice = page => page.locator('[data-dice-index]');

try {
  const flat = await open(360, 'reduce', true);
  await display(flat, base);
  await flat.locator('[data-dice-scene="flat"]').waitFor();
  assert.equal(await dice(flat).count(), 5);
  assert.ok(await flat.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const held = dice(flat).nth(1);
  assert.equal(await held.getAttribute('aria-pressed'), 'true');
  assert.ok((await held.boundingBox()).width >= 48);
  assert.ok((await held.boundingBox()).height >= 48);
  await held.tap();
  await flat.getByRole('button', { name: 'Roll dice', exact: true }).tap();
  assert.deepEqual(await flat.evaluate(() => window.actions), [1, 'roll']);
  await display(flat, { ...base, held: [true, true, true, true, true] });
  assert.equal(await flat.getByRole('button', { name: 'Roll dice', exact: true }).isEnabled(), false);
  await display(flat, { ...base, canHold: false, canRoll: false });
  assert.equal(await held.isEnabled(), false);
  assert.equal(await flat.getByRole('button', { name: 'Roll dice', exact: true }).isEnabled(), false);
  await flat.close();

  const three = await open(390, 'no-preference');
  await display(three, base);
  await three.locator('[data-dice-scene="webgl"]').waitFor();
  assert.equal(await dice(three).nth(1).evaluate(target => getComputedStyle(target).backgroundColor), 'rgba(0, 0, 0, 0)',
    'the pressed-state target does not cover the held 3D die');
  const reroll = { ...base, version: 2, rollId: 'second', dice: [6, 3, 2, 4, 1] };
  await display(three, reroll);
  await three.locator('[data-dice-rolling="true"]').waitFor();
  assert.equal(await dice(three).nth(1).getAttribute('data-dice-face'), '3');
  assert.equal(await dice(three).nth(0).isEnabled(), false);
  await three.locator('[data-dice-rolling="false"]').waitFor();
  const sceneMode = await three.locator('.dice-tray').evaluate(tray => [tray.dataset.diceScene, tray.dataset.diceFallback]);
  assert.equal(sceneMode[0], 'webgl', 'WebGL remains active through the roll, fallback: ' + sceneMode[1]);
  const faces = await dice(three).evaluateAll(elements => elements.map(element => Number(element.dataset.diceFace)));
  assert.deepEqual(faces, reroll.dice);
  const actualTops = await dice(three).evaluateAll(elements =>
    elements.map(element => Number(element.dataset.diceRenderedFace)));
  assert.deepEqual(actualTops, reroll.dice);
  await dice(three).nth(0).tap();
  await display(three, reroll);
  assert.deepEqual(await three.evaluate(() => window.actions), [true, false, 0]);
  const firstDie = dice(three).nth(0);
  const playY = (await firstDie.boundingBox()).y;
  const heldAgain = [true, true, false, false, false];
  await display(three, { ...reroll, version: 3, held: heldAgain });
  await three.waitForFunction(y => document.querySelector('[data-dice-index="0"]').getBoundingClientRect().y < y - 28, playY);
  assert.equal(await firstDie.getAttribute('data-dice-rendered-face'), '6');
  await display(three, { ...reroll, version: 4 });
  await three.waitForFunction(y => Math.abs(document.querySelector('[data-dice-index="0"]').getBoundingClientRect().y - y) < 2, playY);
  await three.evaluate(data => {
    window.widget.render({ ...data, version: 5, rollId: 'third' });
    if (document.querySelector('.dice-table').dataset.diceRolling !== 'true') throw new Error('Expected a live roll');
    window.widget.render({ ...data, version: 6, rollId: 'third', held: [true, true, false, false, false] });
  }, reroll);
  await three.locator('[data-dice-rolling="false"]').waitFor({ timeout: 3000 });
  assert.equal(await firstDie.getAttribute('aria-pressed'), 'true');
  const resumedFaces = [2, 3, 4, 5, 6];
  await three.evaluate(data => {
    window.widget.render(data);
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }, { ...reroll, version: 7, rollId: 'fourth', dice: resumedFaces });
  assert.deepEqual(await dice(three).evaluateAll(elements =>
    elements.map(element => Number(element.dataset.diceRenderedFace))), resumedFaces);
  await three.getByRole('button', { name: 'Enable sound' }).tap();
  await three.getByRole('button', { name: 'Mute sound' }).waitFor();
  await three.getByRole('button', { name: 'Mute sound' }).tap();
  await three.getByRole('button', { name: 'Enable sound' }).waitFor();
  await three.locator('canvas').evaluate(canvas => {
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  });
  await three.locator('[data-dice-scene="flat"]').waitFor();
  assert.equal(await firstDie.getAttribute('data-dice-face'), '2');
  assert.ok(await firstDie.isEnabled(), 'renderer loss keeps the hold control usable');
  await three.evaluate(() => window.widget.destroy());
  assert.equal(await three.locator('#desk canvas').count(), 0);
  console.log('PASS mobile WebGL result, direct holding, duplicate broadcast, GPU cleanup, reduced-motion fallback and spectator blocking.');
} finally {
  await browser.close();
  site.close();
}
