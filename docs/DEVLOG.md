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
