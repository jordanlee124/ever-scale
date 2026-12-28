# Ever Scale

An endless browser game for phone and desktop. You are a small one-eyed creature. Eat what is smaller,
survive what is bigger, and every time you grow tenfold the camera pulls out: the world that hunted you
becomes a pinch of crumbs, and a new one takes its place. There is no last scale.

## Run it

    npm start        # then open http://localhost:8080
    npm test         # rules and formatting
    npm run balance  # an autopilot plays many runs and prints how far each one got

There is nothing to install or build. It needs a web server only because browsers don't load modules from `file://`.

## How "forever" works

- **Relative size.** Each scale is played between the same two radii, then the world is divided by ten.
- **Logarithms.** Power and threat are stored as log10 values and combat uses only their difference, so nothing overflows.
- **No dead upgrades.** Past what a screen can show (fire rate, shots, moons, growth), the surplus becomes damage.
- **Runs end, progress doesn't.** Threat outpaces a run in the end. A run that climbs leaves cores, which strengthen every later run.
- **Content is seeded.** Species, ranks, world laws and names past the known universe are generated.

## Where things are

| File | What it holds |
| --- | --- |
| `js/sim.js` | All the rules. Tuning numbers are in `T`, upgrades in `MUTATIONS`, world rules in `LAWS` |
| `js/draw.js` | Canvas drawing |
| `js/main.js` | Menus, input, saving, the loop |
| `js/format.js` | Names and numbers |
| `js/sound.js` | Synthesised sounds |

Progress is saved in the browser's local storage, so it does not follow a player to another device.
