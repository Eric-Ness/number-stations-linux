// The boot splash: the waterfall, the panel and the bar, on screens of several sizes.
//   node --test test/*.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { play, source } from './helpers/plymouth.mjs';

const SCREENS = [[800, 600], [1024, 768], [1920, 1080], [1080, 1920], [3840, 2160]];
const middle = (s) => s.x + s.image.width / 2;

/** The waterfall leaves no part of the screen bare. */
function covered(splash) {
  const strips = splash.named('strip.png').sort((a, b) => a.y - b.y);
  assert.equal(strips.length, 3);
  for (const s of strips) assert.ok(s.x <= 0 && s.x + s.image.width >= splash.screen.width - 1, 'across');
  for (const [i, s] of strips.slice(1).entries()) assert.equal(s.y, strips[i].y + strips[i].image.height, 'no gap');
  assert.ok(strips[0].y <= 0 && strips[2].y + strips[2].image.height >= splash.screen.height, 'down');
}

test('it fills any screen, with everything in the middle and in order', () => {
  for (const [width, height] of SCREENS) {
    const splash = play(width, height);
    covered(splash);
    const parts = ['panel.png', 'watermark.png', 'title.png', 'sub.png', 'bar-bg.png'].map(splash.one);
    for (const p of parts) assert.ok(Math.abs(middle(p) - width / 2) <= 1, `${p.image.name} on ${width}x${height}`);
    const [panel, ...rest] = parts;
    for (const [i, p] of rest.entries()) {
      assert.ok(p.z > panel.z && p.y >= 0 && p.y + p.image.height <= height, `${p.image.name} on ${width}x${height}`);
      if (i) assert.ok(p.y > rest[i - 1].y, `${p.image.name} is below ${rest[i - 1].image.name}`); // their see-through edges may overlap
    }
  }
});

test('the waterfall moves about ten times a second and never leaves a gap', () => {
  const splash = play(1024, 768);
  const strip = splash.named('strip.png')[0];
  const seen = new Set();
  for (let i = 0; i < 50; i++) { splash.on.Refresh(); seen.add(strip.y); }
  assert.ok(seen.size >= 10 && seen.size <= 11, `${seen.size} places in a second`);
  const down = strip.y;
  let turned = false;
  for (let i = 0; i < 200 && !turned; i++) { splash.seconds(1); covered(splash); turned = strip.y < down; }
  assert.ok(turned, 'it starts over');
});

test('it is laid out again when the screen changes size', () => {
  const splash = play(800, 600);
  splash.seconds(20);
  Object.assign(splash.screen, { width: 1920, height: 1080 });
  splash.on.Refresh();
  covered(splash);
  assert.ok(Math.abs(middle(splash.one('title.png')) - 960) <= 1);
  Object.assign(splash.screen, { width: 640, height: 480 }); // a strip shorter than it had come down
  splash.seconds(1);
  covered(splash);
});

test('the bar fills with the boot, inside its frame', () => {
  const splash = play(1920, 1080);
  splash.on.BootProgress(0, 0);
  assert.equal(splash.named('bar.png').length, 0, 'nothing to draw yet');
  let last = 0;
  for (const part of [0.1, 0.5, 1]) {
    splash.on.BootProgress(10 * part, part);
    const bar = splash.one('bar.png'), frame = splash.one('bar-bg.png');
    assert.ok(bar.image.width > last && bar.image.width <= frame.image.width);
    assert.deepEqual([bar.x, bar.y], [frame.x, frame.y]);
    last = bar.image.width;
  }
});

test('messages and password prompts show under the panel, and go', () => {
  const splash = play(1920, 1080);
  splash.on.Message('Checking disk');
  assert.equal(splash.text(), 'Checking disk');
  assert.equal(middle(splash.one('text:Checking disk')), 960);
  splash.on.DisplayPassword('Password:', 3);
  assert.equal(splash.text(), 'Password:  ***');
  splash.on.DisplayNormal();
  assert.equal(splash.text(), '');
});

test('the spec carries every picture the splash uses', () => {
  const spec = readFileSync(new URL('../linuxlive.yaml', import.meta.url), 'utf8');
  for (const [, name] of source.matchAll(/Image\("([\w-]+\.png)"\)/g)) assert.ok(name === 'watermark.png' || spec.includes(`- assets/splash/${name}`), name);
});
