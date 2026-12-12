# The Signal Box

A 3D turn-based railway signalling puzzle. Dusk at a country station,
and every train wants the road at once. Work the lever frame: set the
points, clear the semaphore signals, and berth the **Mail**, the
**Coal** and the **Passengers** — each in its own place — before the
timetable runs out.

![The Signal Box menu over the live dusk yard](docs/screenshots/menu-1280x720.png)

**Play it:** https://namdev-muse.github.io/signal-box/ — v1.0.0, twelve yards.

## How to play

One tap, one turn. There are exactly three kinds of work:

- **Advance** a train one block (1 turn) — tap the train, its register
  button, or its number key (`1`/`2`/`3`). It follows the points as
  they stand.
- **Points lever** (`Q` / `W` / `E`, 1 turn) cycles a junction's points to
  the next route. The frame shows where the points stand — never
  where they should. No oracle, ever.
- **Signal lever** (`A` / `S` / `D`, 1 turn) clears the semaphore. A train
  may only leave a junction past a cleared signal, and moving the
  points drops the signal back to danger — real interlocking. Points
  first, then signal, then advance.

Points cannot move under a train standing on the junction, and no
train may enter an occupied block. Work that cannot be done is
refused by name and costs nothing. Wrong sidings end at the buffer
stops; restart (`R`) is instant and failure is cheap.

Win by berthing every train at its own destination within the
timetable. Route-setting competes with movement — every flip and
signal-clear is a turn no train moves — so the order you dispatch
trains in is the puzzle. Match par for rank **S**; best score and rank
are saved per yard.

![Working the evening timetable](docs/screenshots/gameplay-1280x720.png)

## Yards (v1.0.0)

Twelve hand-crafted yards. From yard 4 the register's depth pages
open, one system at a time, then combined:

- **Coupling** — a wagon (fish van, milk churns, parcels van, brake
  van) stands in a siding bound for one train's berth. Shunt the
  train in to couple, tap Advance again to **draw out** backwards
  to the junction, then berth with the wagon behind you (+150).
  A siding with no wagon of yours is still a buffer trap.
- **Coal** — every advance burns one block, counted in the register.
  Caps sit one block above the par route where a loop or shunt
  detour could waste them; wasteful shunting strands the engine.
- **Express** — one train must berth by its deadline turn or the
  yard fails. It jumps the dispatch queue, which costs extra flips
  for everyone else.

1. **First Lever** — one train, one junction, worked twice two
   different ways: the Mail vans must run round the goods loop before
   they can draw into the platform. Par 23, timetable 24.
2. **Two Trains, One Lever** — the Passengers and the Coal share one
   junction; which you send first decides how many flips the yard
   costs. Par 20, timetable 22.
3. **The Evening Timetable** — three trains, two junctions, dispatch
   order is everything. Par 29, timetable 31.
4. **Four Roads at Dusk** — coupling: shunt the Mail into the Quarry
   siding for the fish van, draw out, and berth. Par 35, timetable 37.
5. **The Run-Round** — coal + express: the 6.40 loops and berths by
   turn 20 on 14 blocks of coal. Par 33, timetable 35.
6. **The Single Line** — express: the Coal is wanted by turn 20 and
   jumps the queue east. Par 34, timetable 36.
7. **Three Frames** — coupling at the far frame: milk churns from
   the cattle dock behind the Passengers. Par 40, timetable 42.
8. **Turn the Coal Wagons** — coal + express on the same engine:
   loop, then berth by turn 30 on 13 blocks. Par 39, timetable 41.
9. **The Night Mail** — express: the Mail threads three frames and
   berths by turn 32. Par 40, timetable 42.
10. **The Diamond Crossing** — coupling + express: parcels van from
    the goods siding, Mail due by turn 38. Par 46, timetable 48.
11. **The Inspector's Visit** — all three pages: Passengers by turn
    30, Mail shunts the brake van on 21 blocks of coal. Par 49,
    timetable 52.
12. **Last Train Home** — all three, counted to the block: fish van
    shunt, Mail by turn 44, coal stages 14 and 15. Par 51,
    timetable 54.

Pars are certified exactly by a BFS solver over the public state
(train positions + points + signals + coal/express/wagon state) —
see `tests/bot.js`. A random-act bot wins 0/500 seeded trials on
every yard; always-advance / always-flip / always-signal bots fail;
and ablation bots that ignore a depth system fail the yards it
gates: express-blind planners miss their deadlines, coupling-blind
planners berth every train and still never win, and a coal-blind
detour bot strands its engine out of coal.

![Shunting the fish van out of the quarry siding](docs/screenshots/yard4-coupling-1280x720.png)

## Feel of the box (v1.0.0)

Every piece of work answers within a breath: the ground lever swings
and the points disc turns to the standing route, the semaphore arm
rises with a green spectacle pulse, a departing train drops its
signal back to danger behind it, and refused work flinches on the
very control you touched while the register names the reason —
buffer stops thud lower than a signal at danger. The menu is two register
sheets pinned over the live dusk yard — Millbrook station with its
posters and luggage trolley, the signal box, water tower, telegraph
poles and the village spire behind, lineside fence in front — and
destination name boards stand behind their roads, so a berthed
train is never hidden by its own sign. The timetable bar
carries a par marker and berthed pips; the score counts up; the
station band gains a layer (arpeggio, melody, platform bell) for
each train berthed. And the timetable is the clock: as turns burn,
the sun sinks, the sky deepens from amber to indigo, and the lamps
take over — a missed timetable ends in full night.

## Controls

Click a train to advance it · click a ground lever / semaphore in the
yard, or use the lever frame · `Q`/`W`/`E` points · `A`/`S`/`D` signals ·
`1`/`2`/`3` advance train · arrows select · `Enter` advances selected ·
`R` restarts · `Esc` pauses. Every input is a discrete tap — no holds.

## Tech

Three.js 0.160.0 via pinned jsdelivr import map, no build step, static
files (GitHub Pages ready). The sim (`physics.js`) is pure and
deterministic — no DOM, no Three.js, no `Math.random` — and is shared
by the game and the test bots.

```sh
npm test              # smoke (sim rules) + bot (solver/random gates)
npm run render-check  # headless browser: screens, playthrough, denials
npm run tail-check    # size sweep 1280x720 / 2560x1080 / 1080x2340
npm run screenshots   # regenerate docs/screenshots
npm run serve         # local play at http://localhost:8966
```

## Known issues

None game-breaking. Cosmetic only: the station name board is partly
occluded by a lamp post at some yard angles, the foreground gravel
reads fairly empty, and corner trees clip at the bottom edge in
portrait. Desktop-first by design; portrait is playable but the
register and lever frame are at their tightest there.

## License

MIT — see [LICENSE](LICENSE).
