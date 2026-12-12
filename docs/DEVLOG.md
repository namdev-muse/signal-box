# The Signal Box — devlog

## v0.1.0 — First Lever (M1 core, built locally)

The fortieth-first game in the rolling sprint, and the third 3D game
of its loop. A dusk country station, worked one tap at a time.

**The verb:** work the yard. Advance a train one block, flip a
junction's points, clear its semaphore — each costs one turn of the
timetable, so route-setting competes with movement and dispatch order
is the puzzle. Signal interlocking is real: moving points drops the
signal to danger, and a train may only leave a junction past a
cleared signal.

**Three yards, taught by doing:** First Lever (the Mail must run
round the goods loop and work the same junction twice, two different
ways), Two Trains One Lever (shared junction; send order decides the
flip count), The Evening Timetable (three trains, two junctions).

**Certified pars:** a BFS solver over the public state (train
positions + points + signals) proves par exactly — 23 / 20 / 29
against timetables 24 / 22 / 31. Random-act bots win 0/500 seeded
trials per yard; always-advance, always-flip, always-signal,
advance-one-train and no-input bots all fail. No oracle anywhere: the
register and frame show where trains and points are, never the route.

**Sealed pages:** coal caps, an express deadline and wagon coupling
are defined and unit-tested in `physics.js`, locked in the register
as "? Coal / ? Express / ? Coupling" chips for the depth milestone.

**Identity:** signal-box timber, cream-and-brick station, brass
levers, semaphore red/white, sage hills, slate roofs, warm lamp amber
at dusk. The UI is the signalman's own kit — a ruled train register
and a timber lever frame — authored for this game only.

Built locally at M1; repo creation, upload, Pages and the first live
playtest are the next milestone run's first job.

## v0.2.0 — Twelve yards (M2 level craft)

The roster grows from three teaching yards to twelve, each with its
own track plan and dispatch problem, solver par strictly increasing
from yard 3: 29 → 30 → 32 → 33 → 35 → 37 → 39 → 41 → 43 → 46.

**New dispatch problems, one at a time:** Four Roads at Dusk teaches
cycle order at a four-road frame (work the roads in the order the
lever visits them); The Run-Round and Turn the Coal Wagons make a
train work the same junction twice, loop first and berth last, with
the other trains threaded between; The Single Line queues three
trains down one road east; Three Frames and The Night Mail thread
three junctions in series; The Diamond Crossing splits the yard
into north and south frames with a trap road between them; Last
Train Home combines loop, four-road frame and three junctions.

**Seeds planted:** every late yard records a seed of the depth
systems to come — coal stages sized to bind later, express timings
inside the timetable, and labelled wagons (fish van, milk churns,
parcels van, brake van) standing in the sidings, waiting for the
coupling roster. The register pages stay sealed until M4.

**Solver, exact and fast:** the BFS par certifier now prunes two
dominated branches (clearing a signal before a train stands on the
junction; advancing somewhere a train can never berth from) —
verified to return identical pars on all twelve yards while
solving ~100× faster, so the full bot gate (random 0/500,
one-strategy, solver replay, par−1 unsolvable) runs in seconds.

Third lever frame wired throughout: `E` flips it, `D` clears its
signal; the roster menu is now a two-column register grid.
