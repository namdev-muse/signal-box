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

## v0.3.0 — Feel & juice (M3)

A feedback tier for every event, sized small/medium/large and fired
within ~100ms: points flips swing the ground lever, turn the points
disc pointer down the standing route, pop the route name and — when
interlocking drops a clear signal — say so in toast, pop and sound.
Signal clears pulse the spectacle lamp; a departing train drops its
signal to danger behind it, audibly. Advances clank on arrival and
pulse the register row; berthing stamps the register, fills a HUD
pip and adds a layer to the station band (arpeggio → melody →
platform bell). Denials are kinded per reason — toast colour, pitch
and a flinch on the refused control (buffer stops thud lowest).
HUD: berthed pips, par marker on the timetable bar, score count-up,
clock pulse per turn, warning ticks and a late vignette inside the
last three turns. The timetable is the clock: dusk deepens as turns
burn (sun sinks, sky/fog darken, lamps and windows take over), a
missed timetable ends in night, and a restart resets to the same
dusk. Lamp states: berthed headlamps and platform lamps burn
bright, idle steam simmers on berthed engines. M2 blemishes fixed:
brass chevron over the selected train (ring alone read as a
junction), smaller steam so signs stay readable, signal box moved
clear of the west roads. Feedback counts, dusk and music lift are
exposed on the debug hook and asserted in the render check — no
event is dead.

## v0.4.0 — Depth systems (M4)

The register's three sealed pages open, layered one system at a
time from yard 4, then combined. **Coupling** teaches first (Y4):
a wagon stands in a dead-end siding, so collecting it is a shunt —
send its train in to couple, tap Advance again to draw out
backwards block by block to the junction (the engine keeps facing
into the siding), set the points, and berth with the wagon behind
you (+150). A siding with no wagon of yours stays a buffer trap,
and another train's wagon fouls the line by name. **Coal + express**
land at Y5: every advance burns a block (caps sit one block above
the par route where a loop/shunt detour could waste them), and the
express train must berth by its deadline turn or the yard fails —
it jumps the dispatch queue and costs extra flips for everyone
else. Then the systems combine: coupling at the far frame (Y7),
coal+express on the same engine (Y8), a Night Mail express (Y9),
coupling+express at the diamond (Y10), and all three pages open
for the Inspector (Y11) and the Last Train Home (Y12). The systems
interact: the shunt detour burns coal and turns against the
express deadline, and dispatch order decides who waits at the
frame. Register chips are live state (coal left, express countdown,
wagon waiting/coupled/delivered) and explain their rule on tap;
rows carry the same readouts, the Advance button becomes Draw out
in a siding, and one-shot warnings name a closing express deadline
or a low coal stage. Yard cards tag their systems on the roster.

Tuning is solver-certified and ablation-proved: pars sawtooth
35/33/34/40/39/40/46/49/51 (teaching yards shorter in turns,
harder in constraints), express deadlines sit below the berth turn
of the route that ignores them, and bots that ignore a system fail
its yards — express-blind planners miss their deadlines,
coupling-blind planners berth every train and still never win, and
a coal-blind detour bot strands its engine out of coal. One seed
was corrected: the Y7 milk churns were bound for the Coal, which
can never get back west from the cattle dock — they ride behind
the Passengers now. Scorecard on active-play captures: avg 2.1,
no category below 2 (art direction 3); M5 owns the PEAK pass
(sign occlusion, foreground dressing, portrait framing).

## v0.5.0 — Graphics & menu max-out (M5)

The PEAK pass. The camera now fits the yard to the aspect instead
of parking at one distance: landscape offsets the yard clear of the
register and lever frame, ultrawide keeps every platform in frame,
and portrait fits the whole yard across the width instead of
shrinking it into a strip. Destination platforms and name boards
moved behind their roads (north side) — a berthed train is never
hidden by its own sign again — and semaphores grew banded posts
and bigger arms. The menu is two register sheets pinned over the
live dusk yard, title sheet and roster sheet with the station
breathing between them, never a flat panel over darkness.

The world filled in: Millbrook gained poster boards, a bench, a
luggage trolley and hanging canopy lamps; a water tower marks the
east end, telegraph poles march west, and the village — church
spire and lit cottages — sits on the north horizon, with a low
lineside fence, bushes, corner trees and haystacks in the
foreground. Procedural plank, slate-course and platform-paving
textures join the grass, gravel and brick; liveries brightened
with cream lining and brass boiler bands; lamp and headlamp glows,
softer steam, and a brighter dusk (exposure, hemisphere and sun
all lifted, lamps taking over as the timetable burns).

## v1.0.0 — Release (M6)

Release only, no new mechanics. The M5 PEAK scorecard (avg 2.6, no
category below 2) and live FUN playtests across the sprint (Y1 at
par Rank S, Y4/Y8/Y12 spread, Y6 at par, Y12 with every depth
system binding) clear the release gate, so the box opens at
v1.0.0: version bump, README play link + known issues, refreshed
screenshots, full test suite re-run, live verification and a final
live playthrough before the tag. Twelve yards, three depth systems
(coupling, coal, express) layered from yard 4 and combined at the
end, solver-certified pars, and a dusk that deepens as the
timetable burns. Last train home.
