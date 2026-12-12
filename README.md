# The Signal Box

A 3D turn-based railway signalling puzzle. Dusk at a country station,
and every train wants the road at once. Work the lever frame: set the
points, clear the semaphore signals, and berth the **Mail**, the
**Coal** and the **Passengers** — each in its own place — before the
timetable runs out.

![The Signal Box menu over the live dusk yard](docs/screenshots/menu-1280x720.png)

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

## Yards (v0.3.0)

Twelve hand-crafted yards, solver par strictly increasing from
yard 3 (29 → 46):

1. **First Lever** — one train, one junction, worked twice two
   different ways: the Mail vans must run round the goods loop before
   they can draw into the platform. Par 23, timetable 24.
2. **Two Trains, One Lever** — the Passengers and the Coal share one
   junction; which you send first decides how many flips the yard
   costs. Par 20, timetable 22.
3. **The Evening Timetable** — three trains, two junctions, dispatch
   order is everything. Par 29, timetable 31.
4. **Four Roads at Dusk** — one four-road frame; work the roads in
   the order the lever cycles them. Par 30, timetable 32.
5. **The Run-Round** — the coaches must loop before they can berth,
   sharing the frame with Coal and Mail. Par 32, timetable 34.
6. **The Single Line** — every train threads one road east, then
   parts at two junctions. Par 33, timetable 35.
7. **Three Frames** — three junctions in a row; each train leaves
   the main at a different one. Par 35, timetable 37.
8. **Turn the Coal Wagons** — the empties loop first and berth last,
   with the other trains threaded between. Par 37, timetable 40.
9. **The Night Mail** — the Mail threads all three frames to the
   far platform. Par 39, timetable 41.
10. **The Diamond Crossing** — north frame, south frame, and the
    Quarry road standing open between them. Par 41, timetable 43.
11. **The Inspector's Visit** — the Mail loops, then threads two
    more frames east under the inspector's eye. Par 43, timetable 45.
12. **Last Train Home** — the whole roster in one yard: loop,
    four-road frame, three junctions. Par 46, timetable 48.

Pars are certified exactly by a BFS solver over the public state
(train positions + points + signals) — see `tests/bot.js`. A
random-act bot wins 0/500 seeded trials on every yard, and
always-advance / always-flip / always-signal bots all fail.

The train register shows three sealed pages — **? Coal**,
**? Express**, **? Coupling** — depth systems already defined and
unit-tested in the sim (coal caps, an express deadline, wagon
coupling in order) that later yards will open, one at a time. Their
seeds are already planted: coal stages that will run short, express
timings that will bind, and wagons standing in the sidings of yards
4, 7, 10, 11 and 12, waiting to be collected.

## Feel of the box (v0.3.0)

Every piece of work answers within a breath: the ground lever swings
and the points disc turns to the standing route, the semaphore arm
rises with a green spectacle pulse, a departing train drops its
signal back to danger behind it, and refused work flinches on the
very control you touched while the register names the reason —
buffer stops thud lower than a signal at danger. The timetable bar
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

## License

MIT — see [LICENSE](LICENSE).
