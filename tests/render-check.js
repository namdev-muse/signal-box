// The Signal Box v0.5.0 — headless render check: menu over the live
// dusk yard, screens, settings toggles, a full solver playthrough of
// yard 1 through the public hooks at par, named denials, keyboard
// play, pause/restart, timetable fail + retry, deep links,
// accessibility toggles, zero console errors.
// Run: node tests/render-check.js
import { launchGame, makeChecker } from './browser-harness.js';
import { LEVELS, solveLevel } from '../physics.js';

const { check, summary } = makeChecker('render-check');
const game = await launchGame({ width: 1280, height: 720 });
const { page } = game;
const info = () => page.evaluate(() => window.__signalbox.info());

try {
  await game.goto();
  let inf = await info();
  check('menu screen over live yard', inf.screen === 'menu', JSON.stringify(inf));
  check('version is 0.5.0', inf.version === '0.5.0');
  const menuText = await page.locator('#screen-menu').innerText();
  check('menu title is THE SIGNAL BOX', /SIGNAL/.test(menuText) && /BOX/.test(menuText));
  check('no engine or version text on the menu', !/three\.js|0\.1\.0/i.test(menuText));
  check('12 yard cards', await page.locator('.yard-card').count() === 12);
  check('primary action is Take the lever frame',
    /Take the lever frame/.test(await page.locator('#btn-play').innerText()));
  check('menu fits 720p without scrolling',
    await page.evaluate(() => {
      const el = document.querySelector('.panel-menu');
      return el.scrollHeight <= el.clientHeight + 2 &&
        el.getBoundingClientRect().bottom <= window.innerHeight;
    }));
  check('menu is two register sheets over the live yard (M5)',
    await page.evaluate(() => {
      const panel = document.querySelector('.panel-menu');
      const cs = getComputedStyle(panel);
      return cs.backgroundImage === 'none' &&
        !!document.querySelector('.menu-left') && !!document.querySelector('.menu-right');
    }));
  check('later yards sealed before unlock',
    await page.locator('.yard-card:disabled').count() === 11);

  // How / settings screens + toggles.
  await page.click('#btn-how');
  await page.waitForTimeout(350);
  check('how-to overlay opens', await page.locator('#screen-how.open').count() === 1);
  const howText = await page.locator('#screen-how').innerText();
  check('how-to teaches advance/points/signal + interlocking + win condition',
    /Advance/.test(howText) && /Points lever/.test(howText) &&
    /Signal lever/.test(howText) && /danger/.test(howText) &&
    /berthing every train/.test(howText));
  check('how-to teaches the depth pages (coupling/coal/express, M4)',
    /coupling/.test(howText) && /draw out backwards/.test(howText) &&
    /coal/.test(howText) && /express/.test(howText));
  await page.click('#btn-how-back');
  await page.waitForTimeout(300);
  await page.click('#btn-settings');
  await page.waitForTimeout(350);
  check('settings overlay opens', await page.locator('#screen-settings.open').count() === 1);
  await page.check('#set-text');
  await page.check('#set-contrast');
  check('large-text + contrast toggles apply',
    await page.evaluate(() =>
      document.body.classList.contains('large-text') &&
      document.body.classList.contains('contrast')));
  await page.uncheck('#set-text');
  await page.uncheck('#set-contrast');
  check('shake/flash/music toggles present and on',
    await page.evaluate(() =>
      ['set-shake', 'set-flash', 'set-music'].every((id) => document.getElementById(id).checked)));
  await page.click('#btn-settings-back');
  await page.waitForTimeout(300);

  // Start yard 1.
  await page.click('#btn-play');
  await page.waitForTimeout(700);
  inf = await info();
  check('play starts yard 1', inf.screen === 'playing' && inf.levelId === 1 && inf.turn === 0,
    JSON.stringify(inf));
  check('HUD + register + lever frame visible',
    await page.evaluate(() =>
      !document.getElementById('hud').classList.contains('hidden') &&
      !document.getElementById('register').classList.contains('hidden') &&
      !document.getElementById('frame').classList.contains('hidden')));
  const registerText = await page.locator('#register').innerText();
  check('register names the Mail and its platform',
    /Mail/.test(registerText) && /Mail Platform/.test(registerText));
  check('depth chips plain on yard 1 (no system tonight, M4)',
    /Coal · full stage/.test(registerText) && /Express · none due/.test(registerText) &&
    /Coupling · no van due/.test(registerText));
  await page.click('#chip-coal');
  await page.waitForTimeout(250);
  check('chip explains itself (no dead button)',
    /Coal:/.test(await page.locator('#toast-text').innerText()));
  check('HUD shows berthed pips + par marker, dusk starts low (M3)',
    /Berthed ○ 0\/1/.test(await page.locator('#hud-berthed').innerText()) &&
    await page.locator('#hud-par-marker').count() === 1 &&
    inf.dusk < 0.2 && inf.musicLift === 0, JSON.stringify(inf));
  const frameText = await page.locator('#frame').innerText();
  check('lever frame shows points route + signal danger',
    /Coal Siding/.test(frameText) && /Danger/.test(frameText), frameText);

  // Denial: advance to the junction, try to leave at danger.
  await page.evaluate(() => { window.__signalbox.advance('mail'); window.__signalbox.advance('mail'); });
  await page.waitForTimeout(600);
  inf = await info();
  check('two advances put the Mail on the junction', inf.turn === 2 && inf.trains[0].at === 'j1',
    JSON.stringify(inf.trains));
  await page.evaluate(() => window.__signalbox.advance('mail'));
  await page.waitForTimeout(300);
  inf = await info();
  check('leaving at danger denied, free, named in toast',
    inf.turn === 2 && /Signal at danger/.test(await page.locator('#toast-text').innerText()));
  // Re-trigger the denial and read visibility in-page: under slow
  // software rendering a round-trip can outlast the toast itself.
  check('denial toast is visibly rendered (on class + opacity)',
    await page.evaluate(async () => {
      window.__signalbox.advance('mail');
      await new Promise((r) => setTimeout(r, 450));
      const t = document.getElementById('toast');
      return t.classList.contains('on') && parseFloat(getComputedStyle(t).opacity) > 0.9;
    }));

  inf = await info();
  check('denial fired its feedback tier, toast kinded danger (M3)',
    (inf.feedback.denied || 0) >= 1 && inf.lastFeedback.tier === 'medium' &&
    await page.evaluate(() => document.getElementById('toast').dataset.kind === 'danger'),
    JSON.stringify(inf.feedback));

  // Restart, then solver playthrough at par through public hooks.
  await page.keyboard.press('r');
  await page.waitForTimeout(500);
  inf = await info();
  check('R restarts the yard clean', inf.turn === 0 && inf.screen === 'playing');
  check('restart fired its feedback bundle (M3)', (inf.feedback.restart || 0) >= 1,
    JSON.stringify(inf.feedback));
  const { actions } = solveLevel(LEVELS[0]);
  await page.evaluate((acts) => {
    for (const a of acts) window.__signalbox.act(a);
  }, actions);
  await page.waitForTimeout(1600);
  inf = await info();
  check('solver playthrough wins yard 1 at par',
    inf.status === 'won' && inf.turn === LEVELS[0].par, JSON.stringify(inf));
  check('complete screen shows rank S',
    await page.locator('#screen-complete.open').count() === 1 &&
    (await page.locator('#complete-rank').innerText()) === 'S');
  check('yard 2 unlocked by the win', inf.unlocked >= 2);
  check('every core event fired feedback; music lifted; dusk deepened (M3)',
    ['flip', 'signal', 'advance', 'danger', 'berth', 'won']
      .every((t) => (inf.feedback[t] || 0) >= 1) &&
    inf.musicLift >= 1 && inf.duskTarget > 0.5,
    JSON.stringify({ feedback: inf.feedback, musicLift: inf.musicLift, duskTarget: inf.duskTarget }));
  check('berthed pip filled + score counted up (M3)',
    /Berthed ● 1\/1/.test(await page.locator('#hud-berthed').innerText()) &&
    /425 pts/.test(await page.locator('#hud-score').innerText()));

  // Next yard + keyboard play (Q flip, A signal, 1 advance).
  await page.click('#btn-next');
  await page.waitForTimeout(700);
  inf = await info();
  check('next yard is yard 2', inf.levelId === 2 && inf.screen === 'playing');
  await page.keyboard.press('q');
  await page.waitForTimeout(250);
  await page.keyboard.press('a');
  await page.waitForTimeout(250);
  await page.keyboard.press('1');
  await page.waitForTimeout(600);
  inf = await info();
  check('keyboard Q/A/1 flips, clears, advances (3 turns)',
    inf.turn === 3 && inf.signals[0] === true && inf.trains[0].at === 'j1',
    JSON.stringify(inf));

  // Pause / resume.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  check('Esc pauses', (await info()).screen === 'paused');
  await page.click('#btn-resume');
  await page.waitForTimeout(350);
  check('resume returns to play', (await info()).screen === 'playing');

  // Timetable fail: restart (train clear of the junction), then flip
  // the lever until the budget runs out.
  await page.keyboard.press('r');
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    for (let i = 0; i < 40; i++) window.__signalbox.flip(0);
  });
  await page.waitForTimeout(1600);
  inf = await info();
  check('timetable out loses the yard', inf.status === 'lost', JSON.stringify(inf));
  check('game-over screen opens', await page.locator('#screen-gameover.open').count() === 1);
  await page.click('#btn-retry');
  await page.waitForTimeout(600);
  inf = await info();
  check('retry restarts yard 2 clean', inf.screen === 'playing' && inf.turn === 0 && inf.levelId === 2);

  // Deep links.
  await game.goto('?level=3&unlock=1');
  inf = await info();
  check('deep link ?level=3 starts yard 3 with 3 trains, 2 levers',
    inf.levelId === 3 && inf.trains.length === 3 && inf.points.length === 2);
  check('?unlock=1 unlocks all yards', inf.unlocked === 12);
  const frame3 = await page.locator('#frame').innerText();
  check('yard 3 frame shows both levers standing for the Main',
    (frame3.match(/Main/g) || []).length >= 2, frame3);

  // Yard 12 deep link: three frames, E/D keys work the third.
  await game.goto('?level=12&unlock=1');
  inf = await info();
  check('deep link ?level=12 starts the finale yard, 3 levers',
    inf.levelId === 12 && inf.points.length === 3 && inf.trains.length === 3);
  check('yard 12 frame shows all three levers',
    await page.locator('#frame-levers .lever-group').count() === 3);
  check('three lever frames sit in one row at 1280x720',
    await page.evaluate(() => {
      const tops = [...document.querySelectorAll('#frame-levers .lever-group')]
        .map((el) => el.offsetTop);
      return tops.every((t) => t === tops[0]);
    }));
  const frame12 = await page.locator('#frame').innerText();
  check('third frame keys are E (points) and D (signal)',
    /E/.test(frame12) && /D/.test(frame12), frame12);
  await page.keyboard.press('e');
  await page.waitForTimeout(250);
  inf = await info();
  check('E flips lever 3 (East Main -> Mail Platform)',
    inf.turn === 1 && inf.routes[2] === 'Mail Platform', JSON.stringify(inf.routes));
  await page.keyboard.press('d');
  await page.waitForTimeout(250);
  inf = await info();
  check('D clears lever 3 signal', inf.turn === 2 && inf.signals[2] === true);
  check('lever frame shows cycle position (state, not oracle)',
    /2 of 2/.test(await page.locator('#frame').innerText()));
  await page.waitForTimeout(900);
  inf = await info();
  check('dusk visibly deepens as the timetable burns (M3)',
    inf.dusk > 0.06 && inf.duskTarget > inf.dusk - 0.05,
    JSON.stringify({ dusk: inf.dusk, duskTarget: inf.duskTarget }));

  // M4 depth systems in the real UI: yard 4 coupling shunt.
  await game.goto('?level=4&unlock=1');
  await page.waitForTimeout(700);
  inf = await info();
  const reg4 = await page.locator('#register').innerText();
  check('Y4 coupling chip live, register names the fish van (M4)',
    /Coupling · fish van for the Mail/.test(reg4) && /fish van waiting/.test(reg4), reg4);
  await page.evaluate(() => {
    const h = window.__signalbox;
    h.advance('mail'); h.advance('mail'); h.advance('mail'); h.advance('mail');
    h.signal(0); h.advance('mail'); h.advance('mail'); // into the quarry, couple
  });
  await page.waitForTimeout(900);
  inf = await info();
  check('Y4 shunt couples the fish van, drawing out (M4)',
    inf.wagons[0].attachedTo === 'mail' &&
    inf.trains.find((t) => t.id === 'mail').drawingOut === true &&
    (inf.feedback.couple || 0) >= 1, JSON.stringify(inf.wagons));
  check('register shows coupled + Draw out button (M4)',
    /fish van coupled/.test(await page.locator('#register').innerText()) &&
    /Draw out/.test(await page.locator('#register-mail .advance-btn').innerText()));
  await page.evaluate(() => {
    const h = window.__signalbox;
    h.advance('mail'); h.advance('mail'); // draw out to the junction
  });
  await page.waitForTimeout(900);
  inf = await info();
  check('Y4 drawn out to the junction, drawnOut feedback fired (M4)',
    inf.trains.find((t) => t.id === 'mail').at === 'j1' &&
    inf.trains.find((t) => t.id === 'mail').drawingOut === false &&
    (inf.feedback.drawnOut || 0) >= 1, JSON.stringify(inf.trains));

  // Yard 5: coal + express readouts count down.
  await game.goto('?level=5&unlock=1');
  await page.waitForTimeout(700);
  const reg5 = await page.locator('#register').innerText();
  check('Y5 coal + express chips and row readouts live (M4)',
    /Coal · Passengers 14\/14/.test(reg5) &&
    /Express · Passengers by 20 · 20 left/.test(reg5) &&
    /coal 14/.test(reg5), reg5);
  await page.evaluate(() => window.__signalbox.advance('pass'));
  await page.waitForTimeout(600);
  inf = await info();
  check('Y5 advancing burns coal, express counts down (M4)',
    inf.coalLeft.pass === 13 &&
    /19 left/.test(await page.locator('#chip-express').innerText()),
    JSON.stringify(inf.coalLeft));

  // Yard 12: all three pages live at once.
  await game.goto('?level=12&unlock=1');
  await page.waitForTimeout(700);
  const reg12 = await page.locator('#register').innerText();
  check('Y12 all three depth chips live (M4)',
    /Coal · Coal 14\/14 · Mail 15\/15/.test(reg12) &&
    /Express · Mail by 44/.test(reg12) &&
    /Coupling · fish van for the Mail/.test(reg12), reg12);
  await page.click('#chip-coupling');
  await page.waitForTimeout(250);
  check('coupling chip explains the shunt (M4)',
    /draw out backwards/.test(await page.locator('#toast-text').innerText()));

  check('zero console/page errors', game.errors.length === 0, game.errors.join(' | '));
} finally {
  await game.close();
}
process.exit(summary() > 0 ? 1 : 0);
