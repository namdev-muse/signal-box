// The Signal Box v0.4.0 — bot gates. The anti-slop contract:
//   - a no-input bot fails every yard (nothing berths itself);
//   - a random-act bot cannot flail into a win (500 seeded trials/yard);
//   - one-strategy bots fail everywhere: always-advance runs into
//     buffer stops / danger signals, always-flip never moves a train,
//     always-signal never sets the points, advance-one-train-only
//     leaves the rest of the yard unberthed;
//   - the BFS solver certifies par exactly over the public state
//     (train positions + points + signals + depth-system state) and
//     its route replays through the public inputs to a win at par;
//   - ablation bots that ignore a depth system FAIL the yards it
//     gates (M4): express-blind and coupling-blind planners replay
//     their no-system route into a loss / an undelivered wagon, and
//     a coal-blind detour bot strands its engine out of coal.
// Run: node tests/bot.js
import {
  VERSION, LEVELS, createGame, applyAction, allActions, solveLevel,
  canReachForward,
} from '../physics.js';

let passed = 0; let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
console.log('bot: The Signal Box ' + VERSION);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// No-input: the yard is never won.
for (const level of LEVELS) {
  const s = createGame(level);
  check(`Y${level.id}: no-input bot never wins`, s.status === 'playing' && s.turn === 0);
}

// Random acts (seeded): 500 attempts per yard, zero wins allowed.
for (const level of LEVELS) {
  let wins = 0;
  const actions = allActions(level);
  for (let trial = 0; trial < 500; trial++) {
    const rng = mulberry32(1000 * level.id + trial);
    let s = createGame(level);
    let attempts = 0;
    while (s.status === 'playing' && attempts < 300) {
      attempts++;
      s = applyAction(level, s, actions[Math.floor(rng() * actions.length)]).state;
    }
    if (s.status === 'won') wins++;
  }
  check(`Y${level.id}: random bot wins 0/500`, wins === 0, `wins=${wins}`);
}

// One-strategy bots: repeat one input type forever.
function oneStrategy(level, pick) {
  let s = createGame(level);
  let guard = 0;
  while (s.status === 'playing' && guard++ < 400) {
    const action = pick(s, guard);
    if (!action) break;
    const r = applyAction(level, s, action);
    if (!r.ok && guard > 60) break; // strategy is stuck against a denial
    s = r.state;
  }
  return s;
}
for (const level of LEVELS) {
  const adv = oneStrategy(level, (s, n) => ({
    type: 'advance', train: level.trains[n % level.trains.length].id,
  }));
  check(`Y${level.id}: always-advance bot fails (danger signals / buffer stops)`,
    adv.status !== 'won', `status=${adv.status} turn=${adv.turn}`);
  const flip = oneStrategy(level, (s, n) => ({ type: 'flip', lever: n % level.levers.length }));
  check(`Y${level.id}: always-flip bot fails (no train ever moves)`,
    flip.status === 'lost', `status=${flip.status} turn=${flip.turn}`);
  const sig = oneStrategy(level, (s, n) => ({ type: 'signal', lever: n % level.levers.length }));
  check(`Y${level.id}: always-signal bot fails (points never set)`,
    sig.status !== 'won', `status=${sig.status} turn=${sig.turn}`);
  if (level.trains.length > 1) {
    const solo = oneStrategy(level, () => ({ type: 'advance', train: level.trains[0].id }));
    check(`Y${level.id}: advance-one-train-only bot fails (yard left unberthed)`,
      solo.status !== 'won', `status=${solo.status}`);
  }
}

// Solver: par certified exactly, route replays through public inputs,
// and the route mixes decisions (flips + signals + advances).
for (const level of LEVELS) {
  const solved = solveLevel(level);
  check(`Y${level.id}: solver par ${level.par} == level par`,
    solved && solved.par === level.par, solved && solved.par);
  let s = createGame(level);
  let allOk = true;
  for (const a of solved.actions) {
    const r = applyAction(level, s, a);
    if (!r.ok) allOk = false;
    s = r.state;
  }
  check(`Y${level.id}: solver route replays to a win at par`,
    allOk && s.status === 'won' && s.turn === level.par);
  const flips = solved.actions.filter((a) => a.type === 'flip').length;
  const signals = solved.actions.filter((a) => a.type === 'signal').length;
  const advances = solved.actions.filter((a) => a.type === 'advance').length;
  console.log(`    Y${level.id} ${level.name}: ${flips} flips, ${signals} signal-clears, ${advances} advances, par ${solved.par} (timetable ${level.budget})`);
  check(`Y${level.id}: par route mixes flips, signals and advances`,
    flips > 0 && signals > 0 && advances > 0);
  // A budget one below par must be unsolvable: par is exact, not padded.
  check(`Y${level.id}: budget par-1 is unsolvable (par is tight)`,
    solveLevel({ ...level, budget: level.par - 1 }) === null);
}

// ---- M4 ablation bots: ignore one system, fail its yards ----
function replay(level, actions) {
  let s = createGame(level); const denials = [];
  for (const a of actions) {
    const r = applyAction(level, s, a);
    if (!r.ok) denials.push(r.denial);
    s = r.state;
  }
  return { state: s, denials };
}
for (const level of LEVELS) {
  if (level.express) {
    const blind = { ...level, budget: level.budget + 20 };
    delete blind.express;
    const plan = solveLevel(blind);
    const { state } = replay({ ...level, budget: level.budget + 20 }, plan.actions);
    check(`Y${level.id}: express-blind bot misses the deadline and loses`,
      state.status === 'lost' && state.loseReason === 'express',
      `${state.status}/${state.loseReason}`);
  }
  if (level.wagons && level.wagons.length) {
    const blind = { ...level, budget: level.budget + 20 };
    delete blind.wagons;
    const plan = solveLevel(blind);
    const { state } = replay({ ...level, budget: level.budget + 20 }, plan.actions);
    check(`Y${level.id}: coupling-blind bot berths trains but never wins (wagon undelivered)`,
      state.status !== 'won' && state.wagons.some((w) => !w.delivered),
      state.status);
  }
}
// Coal-blind detour bot: waste the capped engine on an extra loop
// round the goods loop, then plan the rest ignoring coal (express
// lifted to isolate coal). The same route wins without the cap and
// strands with it — coal is what gates the detour.
function planFrom(level, start, maxDepth) {
  const keyOf = (s) => JSON.stringify([
    s.trains.map((t) => t.at + (t.drawingOut ? '!' : '')),
    s.points, s.signals,
    s.wagons.map((w) => (w.delivered ? 'D' : w.attachedTo || w.at)),
    s.visited,
  ]);
  const parent = new Map([[keyOf(start), null]]);
  let frontier = [{ state: start, key: keyOf(start) }];
  const actions = allActions(level);
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next = [];
    for (const { state, key } of frontier) {
      for (const action of actions) {
        if (action.type === 'signal' &&
            !state.trains.some((t) => t.at === level.levers[action.lever].node && !t.berthed)) continue;
        const r = applyAction(level, state, action);
        if (!r.ok) continue;
        if (action.type === 'advance') {
          const def = level.trains.find((t) => t.id === action.train);
          const at = r.state.trains.find((t) => t.id === action.train).at;
          const headingForWagon = (level.wagons || []).some((w) =>
            w.forTrain === action.train &&
            !r.state.wagons.find((x) => x.id === w.id).delivered &&
            !r.state.wagons.find((x) => x.id === w.id).attachedTo &&
            canReachForward(level, at, w.at));
          const shunting = r.state.trains.find((t) => t.id === action.train).drawingOut || headingForWagon;
          if (!canReachForward(level, at, def.dest) && !shunting) continue;
          if (level.requireVisit && level.requireVisit.trainId === action.train &&
              !r.state.visited[action.train] &&
              !canReachForward(level, at, level.requireVisit.node) && !shunting) continue;
        }
        const k = keyOf(r.state);
        if (parent.has(k)) continue;
        parent.set(k, { prev: key, action });
        if (r.state.status === 'won') {
          const acts = []; let cur = k;
          while (parent.get(cur)) { acts.push(parent.get(cur).action); cur = parent.get(cur).prev; }
          return acts.reverse();
        }
        if (r.state.status !== 'playing') continue;
        next.push({ state: r.state, key: k });
      }
    }
    frontier = next;
    if (!frontier.length) break;
  }
  return null;
}
const adv = (train, n) => Array.from({ length: n }, () => ({ type: 'advance', train }));
const coalDetours = [
  { // Y5: Passengers loop twice instead of once.
    level: LEVELS[4],
    detour: [{ type: 'flip', lever: 0 }, ...adv('pass', 3), { type: 'signal', lever: 0 },
      ...adv('pass', 7), { type: 'signal', lever: 0 }, ...adv('pass', 6)],
  },
  { // Y12: Mail loops round the goods loop before its shunt east.
    level: LEVELS[11],
    detour: [{ type: 'flip', lever: 0 }, { type: 'flip', lever: 0 }, { type: 'flip', lever: 0 },
      ...adv('mail', 3), { type: 'signal', lever: 0 }, ...adv('mail', 6)],
  },
];
for (const { level, detour } of coalDetours) {
  const blind = { ...level, budget: level.budget + 40 };
  delete blind.coal; delete blind.express;
  const afterDetour = replay(blind, detour).state;
  const plan = planFrom(blind, afterDetour, 70);
  check(`Y${level.id}: coal-blind detour route exists when coal is ignored`,
    !!plan && replay(blind, [...detour, ...plan]).state.status === 'won');
  const capped = { ...level, budget: level.budget + 40 };
  delete capped.express;
  const { state, denials } = replay(capped, [...detour, ...(plan || [])]);
  check(`Y${level.id}: same detour strands the engine out of coal`,
    state.status !== 'won' && denials.some((d) => /out of coal/.test(d)),
    denials[0] || state.status);
}

console.log(`bot: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
