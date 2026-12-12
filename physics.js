// The Signal Box v0.1.0 — pure deterministic sim (no DOM, no Three.js,
// no Math.random). One readable verb: work the yard, one tap at a time.
// A dusk country station: set the points with the lever frame, then
// advance each train one block at a time to its own destination —
// Mail, Coal, Passengers — before the timetable (turn budget) runs out.
//
// Rules (M1, exact):
//   Signal lever — 1 turn. Clears that junction's semaphore; a train
//                 may only advance OUT of a junction past a cleared
//                 signal. Flipping the points drops the signal back
//                 to danger (interlocking), and it returns to danger
//                 behind each train that leaves the junction. Order
//                 matters: points first, then signal, then advance.
//   Flip lever  — 1 turn. Cycles that junction's points to the next
//                 route. Route-setting competes with movement: a flip
//                 is a turn the trains are not moving, so the ORDER you
//                 dispatch trains in (grouping same-route moves) is
//                 the puzzle. Denied while a train stands on the
//                 junction — you cannot move points under a train.
//   Advance     — 1 turn. Move one train one block along the current
//                 points. Denied (free, named, never silent) into an
//                 occupied block, head-on against a train coming the
//                 other way, from a berthed train, into the buffer
//                 stops of a wrong siding, or after the yard ends.
//   WIN: every train berthed at ITS OWN destination (and every wagon
//        delivered, M4) within the timetable. FAIL: timetable out
//        (or the express deadline missed, M4). Wrong sidings are
//        dead ends — restart is instant, failure is cheap.
//   No oracle: the register shows where trains and points ARE, never
//   which route to take. Par is certified by the BFS solver below
//   over the public state (train positions + points), never by formula.
//
// Depth systems (defined + unit-tested here, locked in the UI as "?"
// register chips until M4 layers them in, one at a time):
//   (a) coal caps — level.coal {trainId: blocks}: advancing burns one
//       block of coal; wasteful shunting into wrong sidings strands
//       the engine ("out of coal" denial). Interacts with route
//       order: a detour is not just turns, it is fuel.
//   (b) timetable express — level.express {trainId, byTurn}: that
//       train must berth by the deadline turn or the yard fails.
//       Interacts with dispatch order: the express jumps the queue,
//       which can cost extra lever flips for everyone else.
//   (c) coupling — level.wagons [{id, name, at, forTrain, dropAt,
//       order}]: a train advancing onto its wagon's block couples to
//       it (wagons must be collected in order); advancing into the
//       wagon's drop block leaves it there, delivered. Win needs
//       every wagon delivered. Interacts with coal + express: the
//       collection detour burns coal and turns against a deadline.

export const VERSION = '0.1.0';

// Level shape:
//   nodes: {id: {x, z, label?, kind?}}   kind: 'dest'|'buffer'|'junction'
//   next:  {nodeId: [toId, ...]}         >1 outgoing = a junction
//   routes:{junctionId: [routeName,...]} parallel to next[junctionId]
//   levers:[{node, name, key, initial}]  one per junction
//   trains:[{id, name, icon, livery, start, dest, destName}]
//   budget, par (solver-certified), hint, blurb
//   coal / express / wagons: M4 depth systems (absent in M1 yards)

export const LEVELS = [
  {
    id: 1, name: 'First Lever', creature: 'the evening Mail',
    blurb: 'One train, one lever. The Mail vans must run round the goods loop before they can draw into the platform — so the same junction is worked twice, two different ways.',
    hint: 'Tap the lever (Q) to cycle the points: Coal → Goods Loop → Mail Platform. Send the Mail round the loop first, then reset the points and draw it into the platform. Points first, then clear the signal (A), then tap the train to advance it — moving points drops the signal to danger.',
    budget: 24, par: 23,
    nodes: {
      w0: { x: -6.8, z: 0 }, wStart: { x: -9.4, z: 0 },
      j1: { x: -4, z: 0, kind: 'junction' },
      c1: { x: -1.2, z: -2.4 }, coalBuf: { x: 1.6, z: -3.6, kind: 'buffer', label: 'Coal Siding' },
      l1: { x: -1.5, z: 2.6 }, l2: { x: 1, z: 4.1 }, l3: { x: -2, z: 5.3 },
      l4: { x: -5.5, z: 5.3 }, l5: { x: -8.2, z: 3.4 }, l6: { x: -8.6, z: 1.7 }, l7: { x: -8.4, z: -0.2 }, l8: { x: -7.2, z: 5.0 },
      m1: { x: -1, z: 0 }, m2: { x: 1.6, z: 0 }, m3: { x: 4.2, z: 0 }, m4: { x: 6.6, z: 0 }, m5: { x: 9.2, z: 0 }, m6: { x: 11.8, z: 0 },
      mailDest: { x: 14.4, z: 0, kind: 'dest', label: 'Mail Platform' },
    },
    next: {
      wStart: ['w0'], w0: ['j1'],
      j1: ['c1', 'l1', 'm1'],
      c1: ['coalBuf'],
      l1: ['l2'], l2: ['l3'], l3: ['l4'], l4: ['l8'], l8: ['l5'], l5: ['l6'], l6: ['l7'], l7: ['w0'],
      m1: ['m2'], m2: ['m3'], m3: ['m4'], m4: ['m5'], m5: ['m6'], m6: ['mailDest'],
    },
    routes: { j1: ['Coal Siding', 'Goods Loop', 'Mail Platform'] },
    requireVisit: { trainId: 'mail', node: 'l3', reason: 'The Mail vans are facing the wrong way — run them round the goods loop first.' },
    levers: [{ node: 'j1', name: 'Lever 1 · West Junction', key: 'Q', initial: 0 }],
    trains: [
      { id: 'mail', name: 'Mail', icon: '✉', livery: 0x8e2f32, start: 'wStart', dest: 'mailDest', destName: 'Mail Platform' },
    ],
  },
  {
    id: 2, name: 'Two Trains, One Lever', creature: 'the 6.40 and the coal empties',
    blurb: 'The Passengers and the Coal share one junction. The points stand for the Quarry siding — neither train wants it.',
    hint: 'One lever serves both trains, and points cannot move under a train standing on the junction. Which train you send first decides how many flips the yard costs. Clear the signal (A) after setting the points, before a train leaves the junction.',
    budget: 22, par: 20,
    nodes: {
      p0: { x: -7.2, z: 2.7 },
      k0: { x: -7.2, z: -2.7 },
      j1: { x: -4.5, z: 0, kind: 'junction' },
      a1: { x: -1.8, z: 1.9 }, a2: { x: 0.8, z: 2.8 }, a3: { x: 3.2, z: 3.2 }, a4: { x: 5.6, z: 3.2 }, a5: { x: 8.2, z: 3.2 }, a6: { x: 10.8, z: 3.2 },
      platDest: { x: 13.4, z: 3.2, kind: 'dest', label: 'Platform 2' },
      b1: { x: -1.8, z: -1.9 }, b2: { x: 0.8, z: -2.8 }, b3: { x: 3.2, z: -3.2 }, b4: { x: 5.6, z: -3.2 }, b5: { x: 8.2, z: -3.2 }, b6: { x: 10.8, z: -3.2 },
      coalDest: { x: 13.4, z: -3.2, kind: 'dest', label: 'Coal Siding' },
      e1: { x: -1.5, z: 0 }, e2: { x: 1.2, z: 0 }, e3: { x: 3.9, z: 0 }, e4: { x: 6.6, z: 0 },
      mainBuf: { x: 9.3, z: 0, kind: 'buffer', label: 'East Main' },
      q1: { x: -1, z: -1.1 }, quarryBuf: { x: 2.2, z: -1.7, kind: 'buffer', label: 'Quarry Siding' },
    },
    next: {
      p0: ['j1'], k0: ['j1'],
      j1: ['a1', 'b1', 'e1', 'q1'],
      a1: ['a2'], a2: ['a3'], a3: ['a4'], a4: ['a5'], a5: ['a6'], a6: ['platDest'],
      b1: ['b2'], b2: ['b3'], b3: ['b4'], b4: ['b5'], b5: ['b6'], b6: ['coalDest'],
      e1: ['e2'], e2: ['e3'], e3: ['e4'], e4: ['mainBuf'],
      q1: ['quarryBuf'],
    },
    routes: { j1: ['Platform 2', 'Coal Siding', 'East Main', 'Quarry Siding'] },
    levers: [{ node: 'j1', name: 'Lever 1 · Station Junction', key: 'Q', initial: 3 }],
    trains: [
      { id: 'pass', name: 'Passengers', icon: '☺', livery: 0x1f5f5b, start: 'p0', dest: 'platDest', destName: 'Platform 2' },
      { id: 'coal', name: 'Coal', icon: '◆', livery: 0x2e2a26, start: 'k0', dest: 'coalDest', destName: 'Coal Siding' },
    ],
  },
  {
    id: 3, name: 'The Evening Timetable', creature: 'three trains before dark',
    blurb: 'Mail, Coal and Passengers all want the road, through two junctions. The timetable is tight tonight.',
    hint: 'Both levers stand for the Main. Dispatch in the order that wastes the fewest flips — every flip and signal-clear is a turn no train moves. Signals: A for Lever 1, S for Lever 2.',
    budget: 31, par: 29,
    nodes: {
      p0: { x: -9.5, z: 3.4 }, p1: { x: -7, z: 2.4 },
      k0: { x: -9.5, z: 0 }, k1: { x: -7, z: 0 },
      m0: { x: -9.5, z: -3.4 }, m1: { x: -7, z: -2.4 },
      merge: { x: -4.5, z: 0 }, x1: { x: -2, z: 0 },
      j1: { x: 0.5, z: 0, kind: 'junction' },
      s1: { x: 3, z: -2 }, mailDest: { x: 5.5, z: -3.1, kind: 'dest', label: 'Mail Siding' },
      y1: { x: 3, z: 0 },
      j2: { x: 5.5, z: 0, kind: 'junction' },
      c1: { x: 8, z: 2 }, coalDest: { x: 10.5, z: 3.1, kind: 'dest', label: 'Coal Siding' },
      z1: { x: 8, z: 0 }, platDest: { x: 10.5, z: 0, kind: 'dest', label: 'Platform 1' },
    },
    next: {
      p0: ['p1'], p1: ['merge'], k0: ['k1'], k1: ['merge'],
      m0: ['m1'], m1: ['merge'], merge: ['x1'], x1: ['j1'],
      j1: ['s1', 'y1'], s1: ['mailDest'],
      y1: ['j2'], j2: ['c1', 'z1'], c1: ['coalDest'], z1: ['platDest'],
    },
    routes: { j1: ['Mail Siding', 'Main'], j2: ['Coal Siding', 'Main'] },
    levers: [
      { node: 'j1', name: 'Lever 1 · West Junction', key: 'Q', initial: 1 },
      { node: 'j2', name: 'Lever 2 · East Junction', key: 'W', initial: 1 },
    ],
    trains: [
      { id: 'pass', name: 'Passengers', icon: '☺', livery: 0x1f5f5b, start: 'p0', dest: 'platDest', destName: 'Platform 1' },
      { id: 'coal', name: 'Coal', icon: '◆', livery: 0x2e2a26, start: 'k0', dest: 'coalDest', destName: 'Coal Siding' },
      { id: 'mail', name: 'Mail', icon: '✉', livery: 0x8e2f32, start: 'm0', dest: 'mailDest', destName: 'Mail Siding' },
    ],
  },
];

export function createGame(level) {
  return {
    levelId: level.id,
    turn: 0,
    status: 'playing', // 'playing' | 'won' | 'lost'
    loseReason: null,
    points: level.levers.map((l) => l.initial),
    signals: level.levers.map(() => false), // false = danger, true = clear
    trains: level.trains.map((t) => ({ id: t.id, at: t.start, berthed: false })),
    coalLeft: level.coal ? { ...level.coal } : null,
    wagons: (level.wagons || []).map((w) => ({
      id: w.id, at: w.at, attachedTo: null, delivered: false,
    })),
    visited: level.requireVisit ? { [level.requireVisit.trainId]: false } : {},
  };
}

function clone(state) {
  return {
    ...state,
    points: [...state.points],
    signals: [...state.signals],
    trains: state.trains.map((t) => ({ ...t })),
    coalLeft: state.coalLeft ? { ...state.coalLeft } : null,
    wagons: state.wagons.map((w) => ({ ...w })),
    visited: { ...state.visited },
  };
}

export function trainDef(level, id) { return level.trains.find((t) => t.id === id); }

// Where would this train go if advanced now? null at a dead end.
export function nextNode(level, state, trainId) {
  const t = state.trains.find((x) => x.id === trainId);
  if (!t) return null;
  const outs = level.next[t.at] || [];
  if (outs.length === 0) return null;
  if (outs.length === 1) return outs[0];
  const li = level.levers.findIndex((l) => l.node === t.at);
  return outs[state.points[li]];
}

export function berthedCount(state) {
  return state.trains.filter((t) => t.berthed).length;
}

export function scoreFor(level, state) {
  let score = berthedCount(state) * 300;
  score += state.wagons.filter((w) => w.delivered).length * 150;
  if (state.status === 'won') score += 100 + Math.max(0, level.budget - state.turn) * 25;
  return score;
}

export function rankFor(level, state) {
  if (state.status !== 'won') return null;
  if (state.turn <= level.par) return 'S';
  if (state.turn <= level.par + 1) return 'A';
  return 'B';
}

function checkEnd(level, s, events) {
  const allBerthed = s.trains.every((t) => t.berthed);
  const allWagons = s.wagons.every((w) => w.delivered);
  if (allBerthed && allWagons) {
    s.status = 'won';
    events.push({ type: 'won' });
    return;
  }
  if (level.express) {
    const ex = s.trains.find((t) => t.id === level.express.trainId);
    if (ex && !ex.berthed && s.turn >= level.express.byTurn) {
      s.status = 'lost';
      s.loseReason = 'express';
      events.push({ type: 'lost', reason: 'express' });
      return;
    }
  }
  if (s.turn >= level.budget) {
    s.status = 'lost';
    s.loseReason = 'timetable';
    events.push({ type: 'lost', reason: 'timetable' });
  }
}

// Apply one action: {type:'flip', lever} | {type:'advance', train}.
// Returns {state, ok, denial, events}. Denied work changes nothing,
// costs no turn, and names the reason — never silent.
export function applyAction(level, state, action) {
  const deny = (denial) => ({ state, ok: false, denial, events: [{ type: 'denied', denial }] });
  if (!action || !['flip', 'advance', 'signal'].includes(action.type)) {
    return deny('The signalman does not understand that.');
  }
  if (state.status !== 'playing') {
    return deny(state.status === 'won'
      ? 'The yard is clear — every train is berthed.'
      : 'The timetable is missed. Restart the yard (R).');
  }

  if (action.type === 'signal') {
    const lever = level.levers[action.lever];
    if (!lever) return deny('There is no such lever in the frame.');
    if (state.signals[action.lever]) {
      return deny(`The ${lever.name} signal is already off — the road is clear.`);
    }
    const s = clone(state);
    s.signals[action.lever] = true;
    s.turn += 1;
    const events = [{ type: 'signal', lever: action.lever }];
    checkEnd(level, s, events);
    return { state: s, ok: true, denial: null, events };
  }

  if (action.type === 'flip') {
    const li = action.lever;
    const lever = level.levers[li];
    if (!lever) return deny('There is no such lever in the frame.');
    const standing = state.trains.find((t) => t.at === lever.node);
    if (standing) {
      return deny(`Points cannot move under the ${trainDef(level, standing.id).name} standing on the junction.`);
    }
    const s = clone(state);
    const outs = level.next[lever.node];
    s.points[li] = (s.points[li] + 1) % outs.length;
    s.signals[li] = false; // interlocking: moving points drops the signal
    s.turn += 1;
    const events = [{
      type: 'flip', lever: li, route: level.routes[lever.node][s.points[li]],
    }];
    checkEnd(level, s, events);
    return { state: s, ok: true, denial: null, events };
  }

  // advance
  const def = trainDef(level, action.train);
  if (!def) return deny('There is no such train in the register.');
  const t = state.trains.find((x) => x.id === action.train);
  if (t.berthed) return deny(`The ${def.name} is already berthed at ${def.destName}.`);
  const dest = nextNode(level, state, action.train);
  if (!dest) {
    const here = level.nodes[t.at];
    return deny(`Buffer stops — the ${def.name} is in ${here.label || 'a dead-end siding'}, and it is not its destination. Restart the yard (R).`);
  }
  const jIndex = level.levers.findIndex((l) => l.node === t.at);
  if (jIndex >= 0 && !state.signals[jIndex]) {
    return deny(`Signal at danger — clear the ${level.levers[jIndex].name} signal before the ${def.name} leaves the junction.`);
  }
  const occupant = state.trains.find((x) => x.at === dest);
  if (occupant) {
    // Head-on swap: the occupant's own next block is where we stand.
    if (nextNode(level, state, occupant.id) === t.at) {
      return deny(`Head-on! The ${trainDef(level, occupant.id).name} is coming the other way into this block.`);
    }
    return deny(`Block occupied — the ${trainDef(level, occupant.id).name} stands in the way.`);
  }
  if (level.requireVisit && level.requireVisit.trainId === def.id &&
      dest === def.dest && !state.visited[def.id]) {
    return deny(level.requireVisit.reason);
  }
  if (state.coalLeft && (state.coalLeft[def.id] ?? 0) <= 0) {
    return deny(`The ${def.name} is out of coal — the fire is cold.`);
  }
  // Coupling rules (M4): a wagon fouling the destination block.
  const wagonHere = state.wagons.find((w) => !w.delivered && !w.attachedTo && w.at === dest);
  if (wagonHere) {
    const wdef = (level.wagons || []).find((w) => w.id === wagonHere.id);
    if (wdef.forTrain !== def.id) {
      return deny(`The ${wdef.name} fouls the line — it is not the ${def.name}'s to move.`);
    }
    const earlier = (level.wagons || []).filter((w) =>
      w.forTrain === def.id && w.order < wdef.order &&
      !state.wagons.find((x) => x.id === w.id).delivered &&
      !state.wagons.find((x) => x.id === w.id).attachedTo);
    if (earlier.length) {
      return deny(`The ${wdef.name} will not couple before the ${earlier[0].name} is collected.`);
    }
  }

  const s = clone(state);
  const st = s.trains.find((x) => x.id === action.train);
  const from = st.at;
  st.at = dest;
  s.turn += 1;
  if (s.coalLeft) s.coalLeft[def.id] -= 1;
  const events = [{ type: 'advance', train: def.id, from, to: dest }];
  const leftJunction = level.levers.findIndex((l) => l.node === from);
  if (leftJunction >= 0) s.signals[leftJunction] = false; // signal returns to danger behind the train
  if (level.requireVisit && level.requireVisit.trainId === def.id &&
      dest === level.requireVisit.node && !s.visited[def.id]) {
    s.visited[def.id] = true;
    events.push({ type: 'turned', train: def.id });
  }
  // Couple / deliver wagons.
  for (const w of s.wagons) {
    const wdef = (level.wagons || []).find((x) => x.id === w.id);
    if (!w.delivered && !w.attachedTo && w.at === dest && wdef.forTrain === def.id) {
      w.attachedTo = def.id; w.at = null;
      events.push({ type: 'couple', wagon: w.id, train: def.id });
    } else if (!w.delivered && w.attachedTo === def.id && wdef.dropAt === dest) {
      w.attachedTo = null; w.at = dest; w.delivered = true;
      events.push({ type: 'deliver', wagon: w.id, train: def.id });
    }
  }
  if (dest === def.dest) {
    st.berthed = true;
    events.push({ type: 'berth', train: def.id });
  }
  checkEnd(level, s, events);
  return { state: s, ok: true, denial: null, events };
}

// Every action the player could tap (denied ones included — the UI
// names the denial; the solver filters to ok actions only).
export function allActions(level) {
  return [
    ...level.levers.map((_, i) => ({ type: 'flip', lever: i })),
    ...level.levers.map((_, i) => ({ type: 'signal', lever: i })),
    ...level.trains.map((t) => ({ type: 'advance', train: t.id })),
  ];
}

function stateKey(state) {
  return [
    state.trains.map((t) => t.at).join(','),
    state.points.join(','),
    state.signals.map((x) => (x ? 1 : 0)).join(','),
    state.coalLeft ? Object.values(state.coalLeft).join(',') : '',
    state.wagons.map((w) => (w.delivered ? 'D' : w.attachedTo || w.at)).join(','),
    Object.values(state.visited).join(','),
  ].join('|');
}

// BFS over the public state: certifies par exactly and returns one
// shortest action list. Depth is bounded by the timetable budget, so
// a level whose budget is below par solves to null.
export function solveLevel(level, maxDepth = level.budget) {
  const start = createGame(level);
  if (start.status === 'won') return { par: 0, actions: [] };
  const seen = new Set([stateKey(start)]);
  let frontier = [{ state: start, actions: [] }];
  for (let depth = 1; depth <= maxDepth; depth++) {
    const nextFrontier = [];
    for (const { state, actions } of frontier) {
      for (const action of allActions(level)) {
        const r = applyAction(level, state, action);
        if (!r.ok) continue;
        const acts = [...actions, action];
        if (r.state.status === 'won') return { par: depth, actions: acts };
        if (r.state.status !== 'playing') continue;
        const key = stateKey(r.state);
        if (seen.has(key)) continue;
        seen.add(key);
        nextFrontier.push({ state: r.state, actions: acts });
      }
    }
    frontier = nextFrontier;
    if (!frontier.length) break;
  }
  return null;
}
