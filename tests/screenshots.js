// The Signal Box v0.5.0 — capture the README / scorecard evidence set
// into docs/screenshots/: menu, active play at three sizes, yard 2
// shared junction, yard 3 three trains, complete, game-over, and a
// signal-clear motion pair.
// Run: node tests/screenshots.js
import path from 'node:path';
import { launchGame, makeChecker, GAME_DIR } from './browser-harness.js';
import { LEVELS, solveLevel } from '../physics.js';

const OUT = path.join(GAME_DIR, 'docs', 'screenshots');
const { check, summary } = makeChecker('screenshots');
const taken = [];
async function snap(game, name) {
  const ok = await game.shot(path.join(OUT, name));
  check(`captured ${name}`, ok);
  if (ok) taken.push(name);
}

{
  const game = await launchGame({ width: 1280, height: 720 });
  const { page } = game;
  try {
    await game.goto();
    await page.waitForTimeout(1800);
    await snap(game, 'menu-1280x720.png');
    await page.click('#btn-play');
    await page.waitForTimeout(800);
    // Mid-yard state: replay the first half of the solver route.
    const { actions } = solveLevel(LEVELS[0]);
    const half = actions.slice(0, Math.floor(actions.length * 0.5));
    await page.evaluate((acts) => {
      for (const a of acts) window.__signalbox.act(a);
    }, half);
    await page.waitForTimeout(2200);
    await snap(game, 'gameplay-1280x720.png');
    // Motion pair: signal clear -> train leaves the junction.
    await game.goto('?level=1&unlock=1');
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const h = window.__signalbox;
      h.flip(0); h.signal(0); h.advance('mail'); h.advance('mail');
    });
    await page.waitForTimeout(500);
    await snap(game, 'motion-a-signal-1280x720.png');
    await page.evaluate(() => window.__signalbox.advance('mail'));
    await page.waitForTimeout(220);
    await snap(game, 'motion-b-depart-1280x720.png');
    // Finish yard 1 for the complete screen.
    await game.goto('?level=1&unlock=1');
    await page.waitForTimeout(700);
    await page.evaluate((acts) => {
      for (const a of acts) window.__signalbox.act(a);
    }, actions);
    await page.waitForTimeout(2400);
    await snap(game, 'complete-1280x720.png');

    // Yard 2: two trains, one lever, mid-dispatch.
    await game.goto('?level=2&unlock=1');
    await page.waitForTimeout(700);
    const acts2 = solveLevel(LEVELS[1]).actions.slice(0, 9);
    await page.evaluate((acts) => {
      for (const a of acts) window.__signalbox.act(a);
    }, acts2);
    await page.waitForTimeout(2200);
    await snap(game, 'yard2-junction-1280x720.png');

    // Yard 3: three trains under the evening timetable.
    await game.goto('?level=3&unlock=1');
    await page.waitForTimeout(700);
    const acts3 = solveLevel(LEVELS[2]).actions.slice(0, 14);
    await page.evaluate((acts) => {
      for (const a of acts) window.__signalbox.act(a);
    }, acts3);
    await page.waitForTimeout(2200);
    await snap(game, 'yard3-timetable-1280x720.png');

    // Yard 7: three frames in a row, mid-dispatch.
    await game.goto('?level=7&unlock=1');
    await page.waitForTimeout(700);
    const acts7 = solveLevel(LEVELS[6]).actions.slice(0, 16);
    await page.evaluate((acts) => {
      for (const a of acts) window.__signalbox.act(a);
    }, acts7);
    await page.waitForTimeout(2200);
    await snap(game, 'yard7-frames-1280x720.png');

    // Yard 12: the finale yard, late-game state.
    await game.goto('?level=12&unlock=1');
    await page.waitForTimeout(700);
    const acts12 = solveLevel(LEVELS[11]).actions.slice(0, 30);
    await page.evaluate((acts) => {
      for (const a of acts) window.__signalbox.act(a);
    }, acts12);
    await page.waitForTimeout(2200);
    await snap(game, 'yard12-finale-1280x720.png');

    // Yard 4: coupling shunt — Mail coupled in the quarry siding.
    await game.goto('?level=4&unlock=1');
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const h = window.__signalbox;
      h.advance('mail'); h.advance('mail'); h.advance('mail'); h.advance('mail');
      h.signal(0); h.advance('mail'); h.advance('mail');
    });
    await page.waitForTimeout(2200);
    await snap(game, 'yard4-coupling-1280x720.png');

    // Yard 10: coupling + express mid-dispatch (late-game systems).
    await game.goto('?level=10&unlock=1');
    await page.waitForTimeout(700);
    const acts10 = solveLevel(LEVELS[9]).actions.slice(0, 26);
    await page.evaluate((acts) => {
      for (const a of acts) window.__signalbox.act(a);
    }, acts10);
    await page.waitForTimeout(2200);
    await snap(game, 'yard10-systems-1280x720.png');

    // Game over: timetable run out.
    await game.goto('?level=1&unlock=1');
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      for (let i = 0; i < 30; i++) window.__signalbox.flip(0);
    });
    await page.waitForTimeout(2400);
    await snap(game, 'gameover-1280x720.png');
    check('zero console/page errors (1280x720 set)', game.errors.length === 0,
      game.errors.join(' | '));
  } finally {
    await game.close();
  }
}

for (const [w, h, label] of [[2560, 1080, '2560x1080'], [1080, 2340, '1080x2340']]) {
  const game = await launchGame({ width: w, height: h });
  try {
    await game.goto('?level=2&unlock=1');
    await game.page.waitForTimeout(700);
    const acts = solveLevel(LEVELS[1]).actions.slice(0, 9);
    await game.page.evaluate((a) => {
      for (const act of a) window.__signalbox.act(act);
    }, acts);
    await game.page.waitForTimeout(2200);
    await snap(game, `gameplay-${label}.png`);
    check(`zero console/page errors (${label})`, game.errors.length === 0,
      game.errors.join(' | '));
  } finally {
    await game.close();
  }
}

console.log('screenshots taken: ' + taken.join(', '));
process.exit(summary() > 0 ? 1 : 0);
