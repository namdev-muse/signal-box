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
- **Points lever** (`Q` / `W`, 1 turn) cycles a junction's points to
  the next route. The frame shows where the points stand — never
  where they should. No oracle, ever.
- **Signal lever** (`A` / `S`, 1 turn) clears the semaphore. A train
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

## Yards (v0.1.0)

1. **First Lever** — one train, one junction, worked twice two
   different ways: the Mail vans must run round the goods loop before
   they can draw into the platform. Par 23, timetable 24.
2. **Two Trains, One Lever** — the Passengers and the Coal share one
   junction; which you send first decides how many flips the yard
   costs. Par 20, timetable 22.
3. **The Evening Timetable** — three trains, two junctions, dispatch
   order is everything. Par 29, timetable 31.

Pars are certified exactly by a BFS solver over the public state
(train positions + points + signals) — see `tests/bot.js`. A
random-act bot wins 0/500 seeded trials on every yard, and
always-advance / always-flip / always-signal bots all fail.

The train register shows three sealed pages — **? Coal**,
**? Express**, **? Coupling** — depth systems already defined and
unit-tested in the sim (coal caps, an express deadline, wagon
coupling in order) that later yards will open, one at a time.

## Controls

Click a train to advance it · click a ground lever / semaphore in the
yard, or use the lever frame · `Q`/`W` points · `A`/`S` signals ·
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
