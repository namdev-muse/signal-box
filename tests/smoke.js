// The Signal Box v0.4.0 — smoke tests for the pure sim: level shape,
// lever/signal/advance rules, every named denial, win/lose/score/rank,
// and the M4 depth systems live from yard 4 (coupling shunt, coal
// caps, express deadlines, combined late).
// Run: node tests/smoke.js
import {
  VERSION, LEVELS, createGame, applyAction, allActions, nextNode,
  berthedCount, scoreFor, rankFor, solveLevel,
} from '../physics.js';

let passed = 0; let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
console.log('smoke: The Signal Box ' + VERSION);
check('version is 0.4.0', VERSION === '0.4.0');
check('12 yards', LEVELS.length === 12);

// ---- level shape ----
for (const level of LEVELS) {
  check(`Y${level.id}: budget above par`, level.budget > level.par);
  check(`Y${level.id}: every lever node is a junction with route names`,
    level.levers.every((l) => level.next[l.node].length > 1 &&
      level.routes[l.node].length === level.next[l.node].length));
  check(`Y${level.id}: trains start on distinct blocks, dests are dest nodes`,
    new Set(level.trains.map((t) => t.start)).size === level.trains.length &&
    level.trains.every((t) => level.nodes[t.dest].kind === 'dest'));
  check(`Y${level.id}: every edge endpoint exists`,
    Object.entries(level.next).every(([from, outs]) =>
      level.nodes[from] && outs.every((to) => level.nodes[to])));
  const solved = solveLevel(level);
  check(`Y${level.id}: solver certifies par ${level.par} within budget ${level.budget}`,
    solved && solved.par === level.par, solved && `solver par ${solved.par}`);
}

// Difficulty curve: M2 pars rose strictly; M4 depth systems make
// the teaching yards (Y5 coal+express, Y8 coal+express) shorter in
// turns but harder in constraints — a sawtooth with rest beats, no
// dip over 2, finale yard the longest. Budgets par+1..par+3.
check('par sawtooth rises overall, no dip over 2, Y12 longest',
  LEVELS.slice(3).every((lv, i, arr) => i === 0 || lv.par >= arr[i - 1].par - 2) &&
  LEVELS[11].par === Math.max(...LEVELS.map((l) => l.par)),
  LEVELS.map((lv) => lv.par).join('/'));
check('every yard has its own name and identity',
  new Set(LEVELS.map((lv) => lv.name)).size === 12 &&
  LEVELS.every((lv) => lv.blurb && lv.hint && lv.creature));
check('budgets sit at par+1..par+3 (tight, random cannot flail in)',
  LEVELS.every((lv) => lv.budget - lv.par >= 1 && lv.budget - lv.par <= 3));
// M4 depth systems live from yard 4, layered one at a time then
// combined. Each system must BIND: coal caps one block above the
// par route's advances, express deadlines below the berth turn of
// the route that ignores them, wagons adding real shunt turns.
for (const level of LEVELS.slice(3)) {
  check(`Y${level.id}: carries at least one live depth system`,
    !!(level.coal || level.express || (level.wagons && level.wagons.length)));
}
check('layering: coupling teaches Y4, coal+express Y5, all three Y11-Y12',
  !!LEVELS[3].wagons && !!LEVELS[4].coal && !!LEVELS[4].express &&
  [LEVELS[10], LEVELS[11]].every((l) => l.wagons && l.coal && l.express));
function replayStats(level, actions) {
  let st = createGame(level); const adv = {}; const berth = {}; const denials = [];
  for (const a of actions) {
    const r = applyAction(level, st, a);
    if (!r.ok) denials.push(r.denial);
    st = r.state;
    if (a.type === 'advance' && r.ok) adv[a.train] = (adv[a.train] || 0) + 1;
    for (const e of r.events) if (e.type === 'berth') berth[e.train] = st.turn;
  }
  return { state: st, adv, berth, denials };
}
for (const level of LEVELS) {
  const { actions } = solveLevel(level);
  const { adv } = replayStats(level, actions);
  if (level.coal) {
    for (const [id, cap] of Object.entries(level.coal)) {
      check(`Y${level.id}: coal cap for ${id} is par advances + 1 (tight)`,
        cap === adv[id] + 1, `cap ${cap} vs advances ${adv[id]}`);
    }
  }
  if (level.express) {
    const blind = { ...level, budget: level.budget + 20 };
    delete blind.express;
    const blindRoute = solveLevel(blind);
    const { berth } = replayStats(blind, blindRoute.actions);
    check(`Y${level.id}: express deadline binds (blind route berths ${berth[level.express.trainId]} > ${level.express.byTurn})`,
      berth[level.express.trainId] > level.express.byTurn);
  }
  if (level.wagons && level.wagons.length) {
    const blind = { ...level, budget: level.budget + 20 };
    delete blind.wagons;
    const blindPar = solveLevel(blind).par;
    check(`Y${level.id}: coupling shunt adds real turns (par ${level.par} > blind ${blindPar})`,
      level.par >= blindPar + 4);
    for (const w of level.wagons) {
      const owner = level.trains.find((t) => t.id === w.forTrain);
      check(`Y${level.id}: ${w.name} stands in a siding for the ${owner.name}, drops at its berth`,
        level.nodes[w.at].kind === 'buffer' && w.dropAt === owner.dest);
    }
  }
}

// ---- core rules on yard 1 ----
{
  const level = LEVELS[0];
  let s = createGame(level);
  check('Y1: starts playing at turn 0, signal at danger',
    s.status === 'playing' && s.turn === 0 && s.signals[0] === false);
  // Advance into the junction is allowed; leaving it needs a clear signal.
  let r = applyAction(level, s, { type: 'advance', train: 'mail' });
  check('Y1: advance one block costs 1 turn', r.ok && r.state.turn === 1);
  s = applyAction(level, r.state, { type: 'advance', train: 'mail' }).state;
  check('Y1: Mail stands on the junction', s.trains[0].at === 'j1' && s.turn === 2);
  r = applyAction(level, s, { type: 'advance', train: 'mail' });
  check('Y1: leaving junction at danger is denied by name, free',
    !r.ok && /Signal at danger/.test(r.denial) && r.state.turn === 2, r.denial);
  r = applyAction(level, s, { type: 'flip', lever: 0 });
  check('Y1: points cannot move under a train on the junction',
    !r.ok && /cannot move under/.test(r.denial) && r.state.turn === 2, r.denial);
  r = applyAction(level, s, { type: 'signal', lever: 0 });
  check('Y1: clearing the signal costs 1 turn', r.ok && r.state.turn === 3 && r.state.signals[0]);
  s = r.state;
  r = applyAction(level, s, { type: 'signal', lever: 0 });
  check('Y1: clearing an already-clear signal is denied, free',
    !r.ok && /already off/.test(r.denial) && r.state.turn === 3, r.denial);
  // Points stand for Coal: the Mail leaves into the coal siding.
  r = applyAction(level, s, { type: 'advance', train: 'mail' });
  check('Y1: train follows the points as they stand', r.ok && r.state.trains[0].at === 'c1');
  check('Y1: signal returns to danger behind the train', r.state.signals[0] === false);
  s = r.state;
  r = applyAction(level, s, { type: 'advance', train: 'mail' });
  s = r.state;
  check('Y1: wrong siding is a buffer stop, not a berth',
    s.trains[0].at === 'coalBuf' && !s.trains[0].berthed);
  r = applyAction(level, s, { type: 'advance', train: 'mail' });
  check('Y1: advancing at the buffer stops is denied by name',
    !r.ok && /Buffer stops/.test(r.denial), r.denial);
}
// Flip drops a cleared signal (interlocking); flip cycles routes.
{
  const level = LEVELS[0];
  let s = createGame(level);
  s = applyAction(level, s, { type: 'signal', lever: 0 }).state;
  const r = applyAction(level, s, { type: 'flip', lever: 0 });
  check('interlocking: flipping points drops the signal to danger',
    r.ok && r.state.signals[0] === false && r.state.points[0] === 1);
  check('flip event names the new route', r.events[0].route === 'Goods Loop');
  let s2 = r.state;
  s2 = applyAction(level, s2, { type: 'flip', lever: 0 }).state;
  s2 = applyAction(level, s2, { type: 'flip', lever: 0 }).state;
  check('points cycle through every route and wrap', s2.points[0] === 0);
}
// requireVisit: platform refused before the run-round loop.
{
  const level = LEVELS[0];
  let s = createGame(level);
  // Flip twice to Mail Platform, clear, advance to m5.
  for (const a of [{ type: 'flip', lever: 0 }, { type: 'flip', lever: 0 },
                   { type: 'signal', lever: 0 },
                   ...Array(9).fill({ type: 'advance', train: 'mail' })]) {
    s = applyAction(level, s, a).state;
  }
  check('Y1: Mail reaches the platform road unturned', s.trains[0].at === 'm6', s.trains[0].at);
  const r = applyAction(level, s, { type: 'advance', train: 'mail' });
  check('Y1: berthing unturned is denied by name (run round the loop first)',
    !r.ok && /facing the wrong way/.test(r.denial), r.denial);
}
// Occupied block + berthed + unknown + after-end denials (yard 2/3).
{
  const level = LEVELS[2];
  let s = createGame(level);
  // Send Passengers to the merge, then Coal into the same merge block.
  s = applyAction(level, s, { type: 'advance', train: 'pass' }).state;
  s = applyAction(level, s, { type: 'advance', train: 'pass' }).state;
  s = applyAction(level, s, { type: 'advance', train: 'coal' }).state;
  const r = applyAction(level, s, { type: 'advance', train: 'coal' });
  check('occupied block denied by name, free',
    !r.ok && /Block occupied/.test(r.denial) && r.state.turn === s.turn, r.denial);
  check('unknown train denied', !applyAction(level, s, { type: 'advance', train: 'ghost' }).ok);
  check('unknown lever denied', !applyAction(level, s, { type: 'flip', lever: 9 }).ok);
  check('nonsense action denied', !applyAction(level, s, { type: 'dance' }).ok);
}
// Head-on swap denial on a synthetic two-way layout.
{
  const level = {
    id: 99, name: 'Head-on test', budget: 10, par: 1,
    nodes: { a: { x: 0, z: 0 }, b: { x: 1, z: 0 }, c: { x: 2, z: 0, kind: 'dest', label: 'C' } },
    next: { a: ['b'], b: ['a'] }, routes: {}, levers: [],
    trains: [
      { id: 'x', name: 'X', icon: 'x', livery: 0, start: 'a', dest: 'c', destName: 'C' },
      { id: 'y', name: 'Y', icon: 'y', livery: 0, start: 'b', dest: 'c', destName: 'C' },
    ],
  };
  const s = createGame(level);
  const r = applyAction(level, s, { type: 'advance', train: 'x' });
  check('head-on swap denied by name', !r.ok && /Head-on/.test(r.denial), r.denial);
}
// Win / lose / score / rank via the solver route on every yard.
for (const level of LEVELS) {
  const { actions } = solveLevel(level);
  let s = createGame(level);
  for (const a of actions) s = applyAction(level, s, a).state;
  check(`Y${level.id}: solver route wins at par, rank S`,
    s.status === 'won' && s.turn === level.par && rankFor(level, s) === 'S');
  check(`Y${level.id}: score = 300/train + 150/wagon + 100 + 25/spare turn`,
    scoreFor(level, s) === level.trains.length * 300 +
      (level.wagons ? level.wagons.length * 150 : 0) +
      100 + (level.budget - level.par) * 25,
    scoreFor(level, s));
  const after = applyAction(level, s, { type: 'flip', lever: 0 });
  check(`Y${level.id}: acting after the yard is won is denied`, !after.ok && /yard is clear/.test(after.denial));
  // Waste turns flipping to run the timetable out.
  let s2 = createGame(level);
  while (s2.status === 'playing') s2 = applyAction(level, s2, { type: 'flip', lever: 0 }).state;
  check(`Y${level.id}: wasting turns loses the yard (${level.express ? 'express' : 'timetable'})`,
    s2.status === 'lost' &&
    s2.loseReason === (level.express ? 'express' : 'timetable') &&
    s2.turn === (level.express ? level.express.byTurn : level.budget),
    `${s2.loseReason} at ${s2.turn}`);
  check(`Y${level.id}: no rank on a loss`, rankFor(level, s2) === null);
  check(`Y${level.id}: berthed count tracks berths`,
    berthedCount(s) === level.trains.length && berthedCount(createGame(level)) === 0);
}
// Rank A/B thresholds.
{
  const level = LEVELS[0];
  const won = (turn) => ({ ...createGame(level), status: 'won', turn });
  check('rank S at par, A at par+1, B beyond',
    rankFor(level, won(level.par)) === 'S' &&
    rankFor(level, won(level.par + 1)) === 'A' &&
    rankFor(level, won(level.par + 2)) === 'B');
}
// nextNode reflects points.
{
  const level = LEVELS[0];
  const s = createGame(level);
  s.trains[0].at = 'j1';
  check('nextNode follows points (Coal first)', nextNode(level, s, 'mail') === 'c1');
  s.points[0] = 2;
  check('nextNode follows points (Mail)', nextNode(level, s, 'mail') === 'm1');
  check('allActions covers flips + signals + advances',
    allActions(LEVELS[2]).length === 2 + 2 + 3);
}

// ---- M4 depth systems: unit rules + the coupling shunt ----
function depthLevel(extra) {
  return {
    id: 98, name: 'Depth test', budget: 20, par: 4,
    nodes: {
      a: { x: 0, z: 0 }, b: { x: 1, z: 0 }, c: { x: 2, z: 0 },
      d: { x: 3, z: 0, kind: 'dest', label: 'Depot' },
    },
    next: { a: ['b'], b: ['c'], c: ['d'] }, routes: {}, levers: [],
    trains: [{ id: 'x', name: 'X', icon: 'x', livery: 0, start: 'a', dest: 'd', destName: 'Depot' }],
    ...extra,
  };
}
{
  // (a) coal caps: advancing burns coal; empty fire strands the engine.
  const level = depthLevel({ coal: { x: 2 } });
  let s = createGame(level);
  s = applyAction(level, s, { type: 'advance', train: 'x' }).state;
  check('coal: advancing burns one block of coal', s.coalLeft.x === 1);
  s = applyAction(level, s, { type: 'advance', train: 'x' }).state;
  const r = applyAction(level, s, { type: 'advance', train: 'x' });
  check('coal: out of coal is denied by name', !r.ok && /out of coal/.test(r.denial), r.denial);
  check('coal: solver respects the cap (unsolvable when starved)',
    solveLevel(level) === null);
  check('coal: solver solves when the cap exactly fits',
    solveLevel(depthLevel({ coal: { x: 3 } })).par === 3);
}
{
  // (b) express deadline: berth by the turn or the yard fails.
  const level = depthLevel({ express: { trainId: 'x', byTurn: 3 } });
  let s = createGame(level);
  for (let i = 0; i < 3; i++) s = applyAction(level, s, { type: 'advance', train: 'x' }).state;
  check('express: berthing on the deadline turn wins', s.status === 'won');
  const late = depthLevel({ express: { trainId: 'x', byTurn: 2 }, levers: [] });
  let s2 = createGame(late);
  s2 = applyAction(late, s2, { type: 'advance', train: 'x' }).state;
  s2 = applyAction(late, s2, { type: 'advance', train: 'x' }).state;
  check('express: missing the deadline fails the yard',
    s2.status === 'lost' && s2.loseReason === 'express');
  check('express: solver prunes routes that miss the deadline',
    solveLevel(late) === null);
}
{
  // (c) coupling: collect in order, deliver at the drop block.
  const level = depthLevel({
    wagons: [
      { id: 'w1', name: 'fish van', at: 'b', forTrain: 'x', dropAt: 'd', order: 1 },
    ],
  });
  let s = createGame(level);
  let r = applyAction(level, s, { type: 'advance', train: 'x' });
  check('coupling: advancing onto the wagon couples it',
    r.ok && r.state.wagons[0].attachedTo === 'x' &&
    r.events.some((e) => e.type === 'couple'));
  s = r.state;
  s = applyAction(level, s, { type: 'advance', train: 'x' }).state;
  r = applyAction(level, s, { type: 'advance', train: 'x' });
  check('coupling: delivering at the drop block + berthing wins',
    r.state.wagons[0].delivered && r.state.status === 'won');
  check('coupling: delivered wagon scores 150',
    scoreFor(level, r.state) === 300 + 150 + 100 + (20 - 3) * 25);
  // Out-of-order collection is refused.
  const ordered = depthLevel({
    wagons: [
      { id: 'w1', name: 'fish van', at: 'c', forTrain: 'x', dropAt: 'd', order: 1 },
      { id: 'w2', name: 'milk churns', at: 'b', forTrain: 'x', dropAt: 'd', order: 2 },
    ],
  });
  const r2 = applyAction(ordered, createGame(ordered), { type: 'advance', train: 'x' });
  check('coupling: out-of-order wagon refused by name',
    !r2.ok && /will not couple before/.test(r2.denial), r2.denial);
  // Another train's wagon fouls the line.
  const fouled = depthLevel({
    wagons: [{ id: 'w1', name: 'fish van', at: 'b', forTrain: 'other', dropAt: 'd', order: 1 }],
  });
  const r3 = applyAction(fouled, createGame(fouled), { type: 'advance', train: 'x' });
  check('coupling: foreign wagon fouls the line, denied by name',
    !r3.ok && /fouls the line/.test(r3.denial), r3.denial);
}

// Coupling shunt on yard 4: enter the quarry, couple, draw out
// backwards to the junction; a siding without your wagon traps.
{
  const level = LEVELS[3];
  let s = createGame(level);
  const seq = [
    ...Array(4).fill({ type: 'advance', train: 'mail' }), // m1, merge, x1, j1 (points stand Quarry)
    { type: 'signal', lever: 0 },
    { type: 'advance', train: 'mail' }, // q1
  ];
  for (const a of seq) s = applyAction(level, s, a).state;
  let r = applyAction(level, s, { type: 'advance', train: 'mail' }); // quarryBuf, couple
  check('shunt: entering the siding couples the fish van',
    r.ok && r.state.wagons[0].attachedTo === 'mail' &&
    r.events.some((e) => e.type === 'couple'));
  s = r.state;
  check('shunt: coupled in a dead end means drawing out',
    s.trains.find((t) => t.id === 'mail').drawingOut === true &&
    nextNode(level, s, 'mail') === 'q1');
  r = applyAction(level, s, { type: 'advance', train: 'mail' });
  check('shunt: advance draws out backwards one block',
    r.ok && r.state.trains.find((t) => t.id === 'mail').at === 'q1' &&
    r.events[0].drawingOut === true);
  s = r.state;
  r = applyAction(level, s, { type: 'advance', train: 'mail' });
  check('shunt: drawing out ends at the junction, drawnOut event fires',
    r.ok && r.state.trains.find((t) => t.id === 'mail').at === 'j1' &&
    r.state.trains.find((t) => t.id === 'mail').drawingOut === false &&
    r.events.some((e) => e.type === 'drawnOut'));
  // Wrong siding without your wagon is still a buffer trap (Y4 pass
  // into the quarry after the van is gone would need the road; use
  // yard 1 coal siding, already covered) — foreign wagon fouls:
  const y7 = LEVELS[6];
  let s7 = createGame(y7);
  s7.trains.find((t) => t.id === 'coal').at = 'b1';
  const rf = applyAction(y7, s7, { type: 'advance', train: 'coal' });
  check('shunt: another train\'s wagon fouls the siding, denied by name',
    !rf.ok && /fouls the line/.test(rf.denial), rf.denial);
}
// Coal caps bind only the listed engines.
{
  const level = LEVELS[4]; // Y5 coal {pass:14}
  let s = createGame(level);
  s = applyAction(level, s, { type: 'advance', train: 'coal' }).state;
  check('coal: uncapped engines burn nothing and never strand',
    s.coalLeft.pass === 14 && !('coal' in s.coalLeft));
  s = applyAction(level, s, { type: 'advance', train: 'pass' }).state;
  check('coal: capped engine burns one block per advance', s.coalLeft.pass === 13);
}

console.log(`smoke: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
