// The Signal Box v0.5.0 — pure deterministic sim (no DOM, no Three.js,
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
// Depth systems (M4: layered in from yard 4, one at a time, then
// combined — coupling Y4, coal+express Y5, all three from Y11):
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
//       every wagon delivered. Wagons stand in dead-end sidings, so
//       coupling is a shunt: enter the siding, couple, then advance
//       again to DRAW OUT backwards block by block to the junction
//       (drawingOut) before setting the points for the road ahead.
//       A siding with no wagon of yours stays a buffer trap.
//       Interacts with coal + express: the collection detour burns
//       coal and turns against a deadline.

export const VERSION = '0.5.0';

// Level shape:
//   nodes: {id: {x, z, label?, kind?}}   kind: 'dest'|'buffer'|'junction'
//   next:  {nodeId: [toId, ...]}         >1 outgoing = a junction
//   routes:{junctionId: [routeName,...]} parallel to next[junctionId]
//   levers:[{node, name, key, initial}]  one per junction
//   trains:[{id, name, icon, livery, start, dest, destName}]
//   budget, par (solver-certified), hint, blurb
//   coal / express / wagons: M4 depth systems (absent in M1 yards)

// Compact yard builder for the M2 yards: nodes as id -> [x, z, kind?,
// label?], track as paths (arrays of node ids). A junction's outgoing
// edges append in path order, which must match its routes order —
// the lever cycles the routes in that order, one flip at a time.
function yard(spec) {
  const nodes = {};
  for (const [id, v] of Object.entries(spec.nodes)) {
    nodes[id] = { x: v[0], z: v[1] };
    if (v[2]) nodes[id].kind = v[2];
    if (v[3]) nodes[id].label = v[3];
  }
  const next = {};
  for (const path of spec.paths) {
    for (let i = 0; i + 1 < path.length; i++) {
      if (!next[path[i]]) next[path[i]] = [];
      if (!next[path[i]].includes(path[i + 1])) next[path[i]].push(path[i + 1]);
    }
  }
  const { paths, ...rest } = spec;
  return { ...rest, nodes, next };
}
const TRAIN_KINDS = {
  mail: { name: 'Mail', icon: '✉', livery: 0xa83a3a },
  coal: { name: 'Coal', icon: '◆', livery: 0x40382e },
  pass: { name: 'Passengers', icon: '☺', livery: 0x257a72 },
};
function train(id, start, dest, destName) {
  return { id, ...TRAIN_KINDS[id], start, dest, destName };
}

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
      { id: 'mail', name: 'Mail', icon: '✉', livery: 0xa83a3a, start: 'wStart', dest: 'mailDest', destName: 'Mail Platform' },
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
      { id: 'pass', name: 'Passengers', icon: '☺', livery: 0x257a72, start: 'p0', dest: 'platDest', destName: 'Platform 2' },
      { id: 'coal', name: 'Coal', icon: '◆', livery: 0x40382e, start: 'k0', dest: 'coalDest', destName: 'Coal Siding' },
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
      { id: 'pass', name: 'Passengers', icon: '☺', livery: 0x257a72, start: 'p0', dest: 'platDest', destName: 'Platform 1' },
      { id: 'coal', name: 'Coal', icon: '◆', livery: 0x40382e, start: 'k0', dest: 'coalDest', destName: 'Coal Siding' },
      { id: 'mail', name: 'Mail', icon: '✉', livery: 0xa83a3a, start: 'm0', dest: 'mailDest', destName: 'Mail Siding' },
    ],
  },
  // ---- Yards 4–12 (M2 track plans, M4 depth systems live).
  // Coupling teaches at Y4 (shunt into the quarry siding, draw out),
  // coal + express at Y5, then the systems combine: wagon Y7,
  // coal+express Y8, express Y9, wagon+express Y10, all three
  // Y11–Y12. Par sawtooths (35/33/34/40/39/40/46/49/51): the
  // system-teaching yards run shorter in turns but bind harder —
  // express deadlines sit below the berth turn of the route that
  // ignores them, and coal caps sit one block above the par route's
  // advances where a loop/shunt detour could waste them.
  yard({
    id: 4, name: 'Four Roads at Dusk', creature: 'one frame, four roads',
    blurb: 'One junction, four roads, and the points stand for the Quarry siding — where a fish van stands waiting for the Mail. The lever cycles one way only.',
    hint: 'Coupling: send the Mail into the Quarry siding to couple to the fish van, then tap Advance again to draw out backwards to the junction. Set the points for the Mail Siding and berth with the van behind you. The lever cycles Platform → Quarry → Mail → Coal…',
    budget: 37, par: 35,
    wagons: [{ id: 'w1', name: 'fish van', at: 'quarryBuf', forTrain: 'mail', dropAt: 'mailDest', order: 1 }],
    nodes: {
      p0: [-10, 3.6], p1: [-7.4, 2.2], k0: [-10, 0], k1: [-7.4, 0],
      m0: [-10, -3.6], m1: [-7.4, -2.2], merge: [-4.9, 0], x1: [-2.5, 0],
      j1: [0, 0, 'junction'],
      a1: [2.4, 1.9], a2: [4.9, 3.3], a3: [7.4, 3.6], platDest: [9.9, 3.6, 'dest', 'Platform 2'],
      q1: [2.3, 0.95], quarryBuf: [4.6, 1.5, 'buffer', 'Quarry Siding'],
      s1: [2.4, -1.2], s2: [4.9, -1.5], s3: [7.4, -1.5], mailDest: [9.9, -1.5, 'dest', 'Mail Siding'],
      c1: [2.4, -2.7], c2: [4.9, -3.7], c3: [7.4, -3.9], coalDest: [9.9, -3.9, 'dest', 'Coal Siding'],
    },
    paths: [
      ['p0', 'p1', 'merge'], ['k0', 'k1', 'merge'], ['m0', 'm1', 'merge'],
      ['merge', 'x1', 'j1'],
      ['j1', 'a1', 'a2', 'a3', 'platDest'],
      ['j1', 'q1', 'quarryBuf'],
      ['j1', 's1', 's2', 's3', 'mailDest'],
      ['j1', 'c1', 'c2', 'c3', 'coalDest'],
    ],
    routes: { j1: ['Platform 2', 'Quarry Siding', 'Mail Siding', 'Coal Siding'] },
    levers: [{ node: 'j1', name: 'Lever 1 · Four Roads', key: 'Q', initial: 1 }],
    trains: [train('pass', 'p0', 'platDest', 'Platform 2'), train('coal', 'k0', 'coalDest', 'Coal Siding'), train('mail', 'm0', 'mailDest', 'Mail Siding')],
  }),
  yard({
    id: 5, name: 'The Run-Round', creature: 'the 6.40 must face the town',
    blurb: 'The coaches are facing the wrong way and must run round the goods loop — the 6.40 is an express tonight, and its coal stage is nearly empty.',
    hint: 'Express + coal: the Passengers must berth by turn 20, and every advance burns one of their 14 blocks of coal — the loop leaves no spare for wandering. Send them round first, then work the Coal and Mail in cycle order.',
    budget: 35, par: 33,
    coal: { pass: 14 },
    express: { trainId: 'pass', byTurn: 20 },
    nodes: {
      p0: [-10.2, 3.2], p1: [-7.8, 1.6], m0: [-10.2, 0], m1: [-7.8, 0],
      k0: [-10.2, -3.2], k1: [-7.8, -1.6], w0: [-5.5, 0], j1: [-3, 0, 'junction'],
      l1: [-0.6, 2.4], l2: [1.2, 4.6], l3: [-1.2, 5.8], l4: [-4.2, 5.6], l5: [-6.8, 3.4],
      a1: [-0.4, 1.1], a2: [2.1, 1.7], platDest: [4.7, 1.9, 'dest', 'Platform 1'],
      s1: [-0.5, -1.3], s2: [2, -1.9], mailDest: [4.6, -2.1, 'dest', 'Mail Siding'],
      c1: [-0.6, -3], c2: [1.9, -4.1], coalDest: [4.5, -4.4, 'dest', 'Coal Siding'],
    },
    paths: [
      ['p0', 'p1', 'w0'], ['m0', 'm1', 'w0'], ['k0', 'k1', 'w0'], ['w0', 'j1'],
      ['j1', 'l1', 'l2', 'l3', 'l4', 'l5', 'w0'],
      ['j1', 'a1', 'a2', 'platDest'],
      ['j1', 's1', 's2', 'mailDest'],
      ['j1', 'c1', 'c2', 'coalDest'],
    ],
    routes: { j1: ['Goods Loop', 'Platform 1', 'Mail Siding', 'Coal Siding'] },
    requireVisit: { trainId: 'pass', node: 'l3', reason: 'The coaches are facing the wrong way — run them round the goods loop first.' },
    levers: [{ node: 'j1', name: 'Lever 1 · Station Junction', key: 'Q', initial: 3 }],
    trains: [train('pass', 'p0', 'platDest', 'Platform 1'), train('coal', 'k0', 'coalDest', 'Coal Siding'), train('mail', 'm0', 'mailDest', 'Mail Siding')],
  }),
  yard({
    id: 6, name: 'The Single Line', creature: 'three trains, one road east',
    blurb: 'Every train must thread the single line east, then part at two junctions. The Coal is wanted at the staithes by turn 20 — it cannot wait its turn tonight.',
    hint: 'Express: the Coal must berth by turn 20, so it jumps the queue — thread it east first even though the frames stand for the Passengers. The East Main at Lever 2 is a trap between the two sidings.',
    budget: 36, par: 34,
    express: { trainId: 'coal', byTurn: 20 },
    nodes: {
      p0: [-10.5, 3.5], p1: [-8, 2.2], k0: [-10.5, 0], k1: [-8, 0],
      m0: [-10.5, -3.5], m1: [-8, -2.2], merge: [-5.6, 0], x1: [-3.2, 0],
      j1: [-0.8, 0, 'junction'],
      s1: [1.6, -2], s2: [4, -3], mailDest: [6.5, -3.3, 'dest', 'Mail Siding'],
      y1: [1.7, 0], j2: [4.2, 0, 'junction'],
      a1: [6.7, 1.9], a2: [9.1, 3], platDest: [11.6, 3.3, 'dest', 'Platform 1'],
      e1: [6.7, 0], mainBuf: [9.2, 0, 'buffer', 'East Main'],
      c1: [6.7, -1.9], c2: [9.1, -3], coalDest: [11.6, -3.3, 'dest', 'Coal Siding'],
    },
    paths: [
      ['p0', 'p1', 'merge'], ['k0', 'k1', 'merge'], ['m0', 'm1', 'merge'],
      ['merge', 'x1', 'j1'],
      ['j1', 'y1', 'j2'],
      ['j1', 's1', 's2', 'mailDest'],
      ['j2', 'a1', 'a2', 'platDest'],
      ['j2', 'e1', 'mainBuf'],
      ['j2', 'c1', 'c2', 'coalDest'],
    ],
    routes: { j1: ['Main', 'Mail Siding'], j2: ['Platform 1', 'East Main', 'Coal Siding'] },
    levers: [
      { node: 'j1', name: 'Lever 1 · West Junction', key: 'Q', initial: 0 },
      { node: 'j2', name: 'Lever 2 · East Junction', key: 'W', initial: 0 },
    ],
    trains: [train('pass', 'p0', 'platDest', 'Platform 1'), train('coal', 'k0', 'coalDest', 'Coal Siding'), train('mail', 'm0', 'mailDest', 'Mail Siding')],
  }),
  yard({
    id: 7, name: 'Three Frames', creature: 'a lever for every road',
    blurb: 'Three junctions in a row, and each train leaves the main at a different one. Milk churns stand at the cattle dock, bound for town behind the Passengers.',
    hint: 'Coupling at the far frame: the Passengers must shunt into the Cattle Dock at Lever 3, couple to the milk churns, draw out, then take the Platform road. Levers Q, W, E — signals A, S, D.',
    budget: 42, par: 40,
    wagons: [{ id: 'w1', name: 'milk churns', at: 'cattleBuf', forTrain: 'pass', dropAt: 'platDest', order: 1 }],
    nodes: {
      p0: [-11, 3.5], p1: [-8.5, 2.2], k0: [-11, 0], k1: [-8.5, 0],
      m0: [-11, -3.5], m1: [-8.5, -2.2], merge: [-6.2, 0], x1: [-4.8, 0],
      j1: [-3.4, 0, 'junction'],
      s1: [-1, -2.2], s2: [1.4, -3.2], mailDest: [3.8, -3.6, 'dest', 'Mail Siding'],
      y1: [-1, 0], j2: [1.4, 0, 'junction'],
      c1: [3.8, 2.2], c2: [6.2, 3.2], coalDest: [8.6, 3.6, 'dest', 'Coal Siding'],
      y2: [3.8, 0], j3: [6.2, 0, 'junction'],
      b1: [8.6, -1.7], cattleBuf: [11, -2.5, 'buffer', 'Cattle Dock'],
      a1: [8.6, 1.7], platDest: [11, 2.5, 'dest', 'Platform 1'],
    },
    paths: [
      ['p0', 'p1', 'merge'], ['k0', 'k1', 'merge'], ['m0', 'm1', 'merge'],
      ['merge', 'x1', 'j1'],
      ['j1', 's1', 's2', 'mailDest'],
      ['j1', 'y1', 'j2'],
      ['j2', 'y2', 'j3'],
      ['j2', 'c1', 'c2', 'coalDest'],
      ['j3', 'b1', 'cattleBuf'],
      ['j3', 'a1', 'platDest'],
    ],
    routes: { j1: ['Mail Siding', 'Main'], j2: ['Main', 'Coal Siding'], j3: ['Cattle Dock', 'Platform 1'] },
    levers: [
      { node: 'j1', name: 'Lever 1 · West Junction', key: 'Q', initial: 1 },
      { node: 'j2', name: 'Lever 2 · Middle Junction', key: 'W', initial: 0 },
      { node: 'j3', name: 'Lever 3 · East Junction', key: 'E', initial: 0 },
    ],
    trains: [train('pass', 'p0', 'platDest', 'Platform 1'), train('coal', 'k0', 'coalDest', 'Coal Siding'), train('mail', 'm0', 'mailDest', 'Mail Siding')],
  }),
  yard({
    id: 8, name: 'Turn the Coal Wagons', creature: 'empties facing the wrong way',
    blurb: 'The coal empties must run round the goods loop before they can berth — wanted at the staithes by turn 30, on 13 blocks of coal. The loop shares a four-road frame with the main.',
    hint: 'Coal + express on the same engine: the Coal berths by turn 30 or the yard fails, and its 13 blocks cover the loop and siding with one to spare. Turn it first; thread the others between its two visits to the frame.',
    budget: 41, par: 39,
    coal: { coal: 13 },
    express: { trainId: 'coal', byTurn: 30 },
    nodes: {
      p0: [-10, 3.4], p1: [-7.6, 2], m0: [-10, 0], m1: [-7.6, 0],
      k0: [-10, -3.4], k1: [-7.6, -2], merge: [-5.4, 0], j1: [-3, 0, 'junction'],
      l1: [-0.6, 2.4], l2: [1.2, 4.6], l3: [-1.2, 5.8], l4: [-4.2, 5.6], l5: [-6.8, 3.2],
      y1: [-0.6, 0], j2: [1.8, 0, 'junction'],
      platDest: [4.3, 2, 'dest', 'Platform 1'],
      mailDest: [4.3, -2, 'dest', 'Mail Siding'],
      q1: [-0.7, -1.6], quarryBuf: [1.6, -2.6, 'buffer', 'Quarry Siding'],
      c1: [-0.5, -3.2], coalDest: [2, -4.3, 'dest', 'Coal Siding'],
    },
    paths: [
      ['p0', 'p1', 'merge'], ['m0', 'm1', 'merge'], ['k0', 'k1', 'merge'], ['merge', 'j1'],
      ['j1', 'l1', 'l2', 'l3', 'l4', 'l5', 'merge'],
      ['j1', 'y1', 'j2'],
      ['j1', 'q1', 'quarryBuf'],
      ['j1', 'c1', 'coalDest'],
      ['j2', 'platDest'],
      ['j2', 'mailDest'],
    ],
    routes: { j1: ['Goods Loop', 'Main', 'Quarry Siding', 'Coal Siding'], j2: ['Platform 1', 'Mail Siding'] },
    requireVisit: { trainId: 'coal', node: 'l3', reason: 'The coal wagons are facing the wrong way — run them round the goods loop first.' },
    levers: [
      { node: 'j1', name: 'Lever 1 · West Junction', key: 'Q', initial: 1 },
      { node: 'j2', name: 'Lever 2 · East Junction', key: 'W', initial: 0 },
    ],
    trains: [train('pass', 'p0', 'platDest', 'Platform 1'), train('coal', 'k0', 'coalDest', 'Coal Siding'), train('mail', 'm0', 'mailDest', 'Mail Siding')],
  }),
  yard({
    id: 9, name: 'The Night Mail', creature: 'the mail must get through',
    blurb: 'The Passengers and the Coal leave the main early; the Night Mail must thread all three frames to the far platform — and berth by turn 32, connection or no connection.',
    hint: 'Express: the Mail berths by turn 32. Every frame stands against it, so it cannot simply go last — walk it east frame by frame while the others wait their turn. Points, signal, advance, three times over.',
    budget: 42, par: 40,
    express: { trainId: 'mail', byTurn: 32 },
    nodes: {
      p0: [-11.2, 3.6], p1: [-8.8, 2.2], k0: [-11.2, 0], k1: [-8.8, 0],
      m0: [-11.2, -3.6], m1: [-8.8, -2.2], merge: [-6.5, 0], x1: [-4.3, 0],
      j1: [-2.1, 0, 'junction'],
      a1: [0.2, 2], a2: [2.4, 2.8], a3: [4.6, 3.2], platDest: [7, 3.4, 'dest', 'Platform 2'],
      y1: [0.3, 0], j2: [2.7, 0, 'junction'],
      q1: [0.2, -2], quarryBuf: [2.6, -3, 'buffer', 'Quarry Siding'],
      c1: [5.1, 1.9], c2: [7.6, 2.4], coalDest: [9.8, 3.2, 'dest', 'Coal Siding'],
      y2: [5.1, 0], j3: [7.5, 0, 'junction'],
      s1: [9.8, 1.6], s2: [12, 2.1], mailDest: [14.2, 2.4, 'dest', 'Mail Platform'],
      e1: [9.9, 0], mainBuf: [12.3, 0, 'buffer', 'East Main'],
      g1: [9.8, -1.6], goodsBuf: [12.2, -2.4, 'buffer', 'Goods Siding'],
    },
    paths: [
      ['p0', 'p1', 'merge'], ['k0', 'k1', 'merge'], ['m0', 'm1', 'merge'],
      ['merge', 'x1', 'j1'],
      ['j1', 'a1', 'a2', 'a3', 'platDest'],
      ['j1', 'y1', 'j2'],
      ['j1', 'q1', 'quarryBuf'],
      ['j2', 'y2', 'j3'],
      ['j2', 'c1', 'c2', 'coalDest'],
      ['j3', 's1', 's2', 'mailDest'],
      ['j3', 'e1', 'mainBuf'],
      ['j3', 'g1', 'goodsBuf'],
    ],
    routes: { j1: ['Platform 2', 'Main', 'Quarry Siding'], j2: ['Main', 'Coal Siding'], j3: ['Mail Platform', 'East Main', 'Goods Siding'] },
    levers: [
      { node: 'j1', name: 'Lever 1 · West Junction', key: 'Q', initial: 2 },
      { node: 'j2', name: 'Lever 2 · Middle Junction', key: 'W', initial: 1 },
      { node: 'j3', name: 'Lever 3 · East Junction', key: 'E', initial: 1 },
    ],
    trains: [train('pass', 'p0', 'platDest', 'Platform 2'), train('coal', 'k0', 'coalDest', 'Coal Siding'), train('mail', 'm0', 'mailDest', 'Mail Platform')],
  }),
  yard({
    id: 10, name: 'The Diamond Crossing', creature: 'north frame, south frame',
    blurb: 'The yard splits at the diamond: Passengers and Mail to the north frame, Coal to the south. A parcels van waits in the goods siding, and the Mail is due by turn 38.',
    hint: 'Coupling + express: the Passengers shunt the Goods Siding at Lever 2 for the parcels van, but the Mail berths by turn 38 — north road order is the whole puzzle. Never park a train on the diamond.',
    budget: 48, par: 46,
    wagons: [{ id: 'w1', name: 'parcels van', at: 'goodsBuf', forTrain: 'pass', dropAt: 'platDest', order: 1 }],
    express: { trainId: 'mail', byTurn: 38 },
    nodes: {
      p0: [-11.4, 3.6], p1: [-9, 2.2], k0: [-11.4, 0], k1: [-9, 0],
      m0: [-11.4, -3.6], m1: [-9, -2.2], merge: [-6.7, 0], x1: [-4.4, 0],
      j1: [-2.1, 0, 'junction'],
      n1: [0.2, -1.9], n2: [2.6, -2.8], j2: [5, -3.4, 'junction'],
      a1: [7.4, -2], a2: [9.7, -1.6], platDest: [12, -1.4, 'dest', 'Platform 1'],
      s1: [7.4, -3.7], s2: [9.8, -4], mailDest: [12.2, -4.2, 'dest', 'Mail Siding'],
      g1: [7.4, -5], goodsBuf: [9.8, -5.6, 'buffer', 'Goods Siding'],
      q1: [0.2, 0], quarryBuf: [2.6, 0, 'buffer', 'Quarry Siding'],
      d1: [0.2, 1.9], d2: [2.6, 2.8], j3: [5, 3.4, 'junction'],
      c1: [7.4, 2.5], c2: [9.8, 2.9], coalDest: [12.2, 3.2, 'dest', 'Coal Siding'],
      b1: [7.4, 4.5], cattleBuf: [9.8, 5.2, 'buffer', 'Cattle Dock'],
    },
    paths: [
      ['p0', 'p1', 'merge'], ['k0', 'k1', 'merge'], ['m0', 'm1', 'merge'],
      ['merge', 'x1', 'j1'],
      ['j1', 'n1', 'n2', 'j2'],
      ['j1', 'q1', 'quarryBuf'],
      ['j1', 'd1', 'd2', 'j3'],
      ['j2', 'a1', 'a2', 'platDest'],
      ['j2', 's1', 's2', 'mailDest'],
      ['j2', 'g1', 'goodsBuf'],
      ['j3', 'c1', 'c2', 'coalDest'],
      ['j3', 'b1', 'cattleBuf'],
    ],
    routes: { j1: ['North Road', 'Quarry Siding', 'South Road'], j2: ['Platform 1', 'Mail Siding', 'Goods Siding'], j3: ['Coal Siding', 'Cattle Dock'] },
    levers: [
      { node: 'j1', name: 'Lever 1 · Diamond Junction', key: 'Q', initial: 1 },
      { node: 'j2', name: 'Lever 2 · North Frame', key: 'W', initial: 2 },
      { node: 'j3', name: 'Lever 3 · South Frame', key: 'E', initial: 1 },
    ],
    trains: [train('pass', 'p0', 'platDest', 'Platform 1'), train('coal', 'k0', 'coalDest', 'Coal Siding'), train('mail', 'm0', 'mailDest', 'Mail Siding')],
  }),
  yard({
    id: 11, name: "The Inspector's Visit", creature: 'everything must be just so',
    blurb: 'The inspector rides the 6.40 tonight — it berths by turn 30. The Mail must run round the loop, shunt the quarry for its brake van, then thread two more frames east, on 21 blocks of coal.',
    hint: 'All three pages open: Passengers express by turn 30, Mail coupling in the Quarry siding, Mail coal counted block by block. The inspector counts every flip — and so does the fireman.',
    budget: 52, par: 49,
    wagons: [{ id: 'w1', name: 'brake van', at: 'quarryBuf', forTrain: 'mail', dropAt: 'mailDest', order: 1 }],
    express: { trainId: 'pass', byTurn: 30 },
    coal: { mail: 21 },
    nodes: {
      p0: [-11.2, 3.6], p1: [-8.8, 2.2], k0: [-11.2, 0], k1: [-8.8, 0],
      m0: [-11.2, -3.6], m1: [-8.8, -2.2], merge: [-6.5, 0], j1: [-4.1, 0, 'junction'],
      l1: [-1.7, 2.5], l3: [-2, 6], l4: [-5, 5.8], l5: [-7.6, 3.4],
      y1: [-1.7, 0], j2: [0.7, 0, 'junction'],
      platDest: [3.4, 2.2, 'dest', 'Platform 1'],
      y2: [3.1, 0], j3: [5.5, 0, 'junction'],
      coalDest: [8.2, 2, 'dest', 'Coal Siding'],
      s1: [7.9, -1.6], s2: [10.3, -2.4], mailDest: [12.8, -2.8, 'dest', 'Mail Platform'],
      q1: [-1.8, -2], quarryBuf: [0.5, -3.1, 'buffer', 'Quarry Siding'],
    },
    paths: [
      ['p0', 'p1', 'merge'], ['k0', 'k1', 'merge'], ['m0', 'm1', 'merge'], ['merge', 'j1'],
      ['j1', 'l1', 'l3', 'l4', 'l5', 'merge'],
      ['j1', 'y1', 'j2'],
      ['j1', 'q1', 'quarryBuf'],
      ['j2', 'platDest'],
      ['j2', 'y2', 'j3'],
      ['j3', 'coalDest'],
      ['j3', 's1', 's2', 'mailDest'],
    ],
    routes: { j1: ['Goods Loop', 'Main', 'Quarry Siding'], j2: ['Platform 1', 'Main'], j3: ['Coal Siding', 'Mail Platform'] },
    requireVisit: { trainId: 'mail', node: 'l3', reason: 'The Mail vans are facing the wrong way — run them round the goods loop first.' },
    levers: [
      { node: 'j1', name: 'Lever 1 · West Junction', key: 'Q', initial: 2 },
      { node: 'j2', name: 'Lever 2 · Middle Junction', key: 'W', initial: 1 },
      { node: 'j3', name: 'Lever 3 · East Junction', key: 'E', initial: 0 },
    ],
    trains: [train('pass', 'p0', 'platDest', 'Platform 1'), train('coal', 'k0', 'coalDest', 'Coal Siding'), train('mail', 'm0', 'mailDest', 'Mail Platform')],
  }),
  yard({
    id: 12, name: 'Last Train Home', creature: 'the whole roster, one last time',
    blurb: 'The last roster of the night: coal wagons to turn, a fish van in the quarry for the Mail, the Mail due by turn 44, and two coal stages counted to the block. Work it clean.',
    hint: 'Everything you know, in one yard: Mail shunts the Quarry and berths by turn 44, Coal loops on 14 blocks, Mail on 15. Cycle order at Lever 1 decides who waits — set points before a train stands on a junction.',
    budget: 54, par: 51,
    wagons: [{ id: 'w1', name: 'fish van', at: 'quarryBuf', forTrain: 'mail', dropAt: 'mailDest', order: 1 }],
    express: { trainId: 'mail', byTurn: 44 },
    coal: { coal: 14, mail: 15 },
    nodes: {
      p0: [-11.4, 3.6], p1: [-9, 2.2], k0: [-11.4, 0], k1: [-9, 0],
      m0: [-11.4, -3.6], m1: [-9, -2.2], merge: [-6.7, 0], j1: [-4.3, 0, 'junction'],
      l1: [-1.9, 2.6], l2: [0, 4.9], l3: [-2.2, 6.1], l4: [-5.2, 5.9], l5: [-7.8, 3.5],
      y1: [-1.9, 0], j2: [0.5, 0, 'junction'],
      a1: [2.9, 2], a2: [5.3, 3], platDest: [7.8, 3.4, 'dest', 'Platform 1'],
      y2: [2.9, 0], j3: [5.3, 0, 'junction'],
      s1: [7.7, -1.7], s2: [10.1, -2.5], mailDest: [12.6, -2.9, 'dest', 'Mail Platform'],
      e1: [7.7, 1.2], mainBuf: [10.1, 1.9, 'buffer', 'East Main'],
      q1: [-2, -2.1], quarryBuf: [0.3, -3.2, 'buffer', 'Quarry Siding'],
      c1: [-1.9, -3.4], c2: [0.5, -4.4], coalDest: [3, -4.8, 'dest', 'Coal Siding'],
    },
    paths: [
      ['p0', 'p1', 'merge'], ['k0', 'k1', 'merge'], ['m0', 'm1', 'merge'], ['merge', 'j1'],
      ['j1', 'l1', 'l2', 'l3', 'l4', 'l5', 'merge'],
      ['j1', 'y1', 'j2'],
      ['j1', 'q1', 'quarryBuf'],
      ['j1', 'c1', 'c2', 'coalDest'],
      ['j2', 'a1', 'a2', 'platDest'],
      ['j2', 'y2', 'j3'],
      ['j3', 'e1', 'mainBuf'],
      ['j3', 's1', 's2', 'mailDest'],
    ],
    routes: {
      j1: ['Goods Loop', 'Main', 'Quarry Siding', 'Coal Siding'],
      j2: ['Platform 1', 'Main'],
      j3: ['East Main', 'Mail Platform'],
    },
    requireVisit: { trainId: 'coal', node: 'l3', reason: 'The coal wagons are facing the wrong way — run them round the goods loop first.' },
    levers: [
      { node: 'j1', name: 'Lever 1 · West Junction', key: 'Q', initial: 1 },
      { node: 'j2', name: 'Lever 2 · Middle Junction', key: 'W', initial: 1 },
      { node: 'j3', name: 'Lever 3 · East Junction', key: 'E', initial: 0 },
    ],
    trains: [train('pass', 'p0', 'platDest', 'Platform 1'), train('coal', 'k0', 'coalDest', 'Coal Siding'), train('mail', 'm0', 'mailDest', 'Mail Platform')],
  }),
];

export function createGame(level) {
  return {
    levelId: level.id,
    turn: 0,
    status: 'playing', // 'playing' | 'won' | 'lost'
    loseReason: null,
    points: level.levers.map((l) => l.initial),
    signals: level.levers.map(() => false), // false = danger, true = clear
    trains: level.trains.map((t) => ({ id: t.id, at: t.start, berthed: false, drawingOut: false })),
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
export function predecessors(level, nodeId) {
  return Object.keys(level.next).filter((id) => level.next[id].includes(nodeId));
}
// Forward reachability cache (level objects are immutable data).
const reachCache = new WeakMap();
export function canReachForward(level, from, target) {
  let per = reachCache.get(level);
  if (!per) { per = new Map(); reachCache.set(level, per); }
  if (!per.has(target)) {
    const seen = new Set([target]); const stack = [target];
    while (stack.length) {
      const n = stack.pop();
      for (const p of predecessors(level, n)) {
        if (!seen.has(p)) { seen.add(p); stack.push(p); }
      }
    }
    per.set(target, seen);
  }
  return per.get(target).has(from);
}

export function nextNode(level, state, trainId) {
  const t = state.trains.find((x) => x.id === trainId);
  if (!t) return null;
  if (t.drawingOut) {
    const preds = predecessors(level, t.at);
    return preds.length === 1 ? preds[0] : null;
  }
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
  if (state.coalLeft && def.id in state.coalLeft && state.coalLeft[def.id] <= 0) {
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
  if (s.coalLeft && def.id in s.coalLeft) s.coalLeft[def.id] -= 1;
  const events = [{ type: 'advance', train: def.id, from, to: dest, drawingOut: !!t.drawingOut }];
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
      // Coupled in a dead-end siding: the next advances draw the
      // train out backwards to the junction (the shunt).
      if (!canReachForward(level, dest, def.dest)) st.drawingOut = true;
    } else if (!w.delivered && w.attachedTo === def.id && wdef.dropAt === dest) {
      w.attachedTo = null; w.at = dest; w.delivered = true;
      events.push({ type: 'deliver', wagon: w.id, train: def.id });
    }
  }
  if (st.drawingOut && t.drawingOut &&
      level.levers.some((l) => l.node === dest)) {
    st.drawingOut = false;
    events.push({ type: 'drawnOut', train: def.id });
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

// BFS over the public state: certifies par exactly and returns one
// shortest action list. Depth is bounded by the timetable budget, so
// a level whose budget is below par solves to null. Two dominated
// branches are pruned without changing par (verified against the
// unpruned search on every yard):
//   - clearing a signal before a train stands on that junction is
//     dominated by clearing it on arrival — a flip in between would
//     drop it to danger anyway, and spending the turn early can only
//     bring the timetable/express deadline closer;
//   - advancing a train somewhere it can never berth from (a
//     dead-end siding, another train's destination, or cut off from
//     its run-round loop) can never lead to a win.
export function solveLevel(level, maxDepth = level.budget) {
  const nodeIds = Object.keys(level.nodes);
  const nodeIdx = new Map(nodeIds.map((id, i) => [id, i]));
  const rev = new Map(nodeIds.map((id) => [id, []]));
  for (const [from, outs] of Object.entries(level.next)) {
    for (const to of outs) rev.get(to).push(from);
  }
  const canReach = (target) => {
    const seen = new Set([target]);
    const stack = [target];
    while (stack.length) {
      const n = stack.pop();
      for (const p of rev.get(n)) {
        if (!seen.has(p)) { seen.add(p); stack.push(p); }
      }
    }
    return seen;
  };
  const destReach = level.trains.map((t) => canReach(t.dest));
  const visitReach = level.requireVisit ? canReach(level.requireVisit.node) : null;
  // Fixed-width positional key: train blocks, points, signals, then
  // the depth-system state when a yard carries it.
  const keyOf = (s) => {
    let k = '';
    for (const t of s.trains) k += String.fromCharCode(nodeIdx.get(t.at) + 1) + (t.drawingOut ? '!' : '');
    k += String.fromCharCode(...s.points.map((p) => p + 1));
    k += String.fromCharCode(...s.signals.map((x) => (x ? 2 : 1)));
    if (s.coalLeft) k += '|' + Object.values(s.coalLeft).join(',');
    if (s.wagons.length) {
      k += '|' + s.wagons.map((w) => (w.delivered ? 'D' : w.attachedTo || w.at)).join(',');
    }
    const vis = Object.values(s.visited);
    if (vis.length) k += '|' + vis.map((v) => (v ? 1 : 0)).join('');
    return k;
  };

  const start = createGame(level);
  if (start.status === 'won') return { par: 0, actions: [] };
  const startKey = keyOf(start);
  const parent = new Map([[startKey, null]]);
  let frontier = [{ state: start, key: startKey }];
  const actions = allActions(level);
  for (let depth = 1; depth <= maxDepth; depth++) {
    const nextFrontier = [];
    for (const { state, key } of frontier) {
      for (const action of actions) {
        if (action.type === 'signal') {
          const node = level.levers[action.lever].node;
          if (!state.trains.some((t) => t.at === node && !t.berthed)) continue;
        }
        const r = applyAction(level, state, action);
        if (!r.ok) continue;
        if (action.type === 'advance') {
          const ti = level.trains.findIndex((t) => t.id === action.train);
          const at = r.state.trains[ti].at;
          // A dead-end siding is only worth entering to couple to
          // your own wagon standing there (then draw out); every
          // other forward-dead block can never lead to a win.
          const headingForWagon = (level.wagons || []).some((w) =>
            w.forTrain === action.train &&
            !r.state.wagons.find((x) => x.id === w.id).delivered &&
            !r.state.wagons.find((x) => x.id === w.id).attachedTo &&
            canReachForward(level, at, w.at));
          const shunting = r.state.trains[ti].drawingOut || headingForWagon;
          if (!destReach[ti].has(at) && !shunting) continue;
          if (visitReach && level.requireVisit.trainId === action.train &&
              !r.state.visited[action.train] && !visitReach.has(at) && !shunting) continue;
        }
        const k = keyOf(r.state);
        if (parent.has(k)) continue;
        parent.set(k, { prev: key, action });
        if (r.state.status === 'won') {
          const acts = [];
          let cur = k;
          while (parent.get(cur)) {
            acts.push(parent.get(cur).action);
            cur = parent.get(cur).prev;
          }
          return { par: depth, actions: acts.reverse() };
        }
        if (r.state.status !== 'playing') continue;
        nextFrontier.push({ state: r.state, key: k });
      }
    }
    frontier = nextFrontier;
    if (!frontier.length) break;
  }
  return null;
}
