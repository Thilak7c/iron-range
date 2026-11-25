# Iron Range

A 3D tank target-practice game that runs in the browser. Drive the **Ranger**, a fictional tank, across a 2 km × 2 km range. Aim the turret with the mouse and hit boards, pop-ups, barrel stacks, rail targets and drone dummies for points.

The whole game is one `index.html` file. Three.js `0.160.0` loads from a CDN. The terrain, models, textures and sounds are all generated in code, with no asset files.

![Chase camera](docs/screenshots/03-chase-cam.png)

## Run it

```bash
npx serve .
```

Then open the address it prints (usually http://localhost:3000). Any static file server works. Opening the file straight from disk (`file://`) won't work, because ES modules need a server.

The game is built for a keyboard and mouse. Touch-only devices show a "Best played with a keyboard and mouse" note, with a button to continue anyway.

## Controls

| Key | Action |
|---|---|
| **W / ↑** | Forward |
| **S / ↓** | Reverse |
| **A / ←**, **D / →** | Turn the hull (pivots on the spot when stopped) |
| **Shift** | Boost (uses the boost bar, which refills) |
| **Space** | Brake |
| **Q / E** | Turn the turret left / right |
| **R / F** | Raise / lower the gun |
| **C** | Switch camera: chase ↔ gunner sight |
| **Tab** (hold) | Show the leaderboard |
| **M** | Mute / unmute |
| **Esc** | Pause menu |

| Mouse | Action |
|---|---|
| Click the game | Take control (pointer lock) |
| Move | Aim. The turret turns at 30°/s; the gun moves between −8° and +20° |
| Left click | Fire (3 s reload) |
| Hold right click | Zoom the gunner sight; the scroll wheel switches 2× / 4× |

Mouse sensitivity, Invert Y, Graphics High/Low and master volume are in **Settings**.

![Controls screen](docs/screenshots/02-controls.png)

## How to play

- **Range Challenge**: 3 minutes and 20 shells. Targets sit in a close zone (100–200 m), a mid zone (300–500 m, plus drones overhead) and a far zone (600–900 m). Drive to good positions and score as much as you can. The round ends when time runs out or you run out of shells.
- **Free Drive**: no timer. Drive onto the ammo crate on the start pad to refill. Free Drive scores don't go on the leaderboard.
- **Difficulty**:
  - **Easy** shows a predicted impact marker.
  - **Normal** gives no aiming help.
  - **Hard** adds wind drift, smaller scoring rings and faster moving targets.

Shells follow a real ballistic arc: 400 m/s muzzle speed with gravity. Far targets need a higher aim. In the gunner sight, the marks **2 / 4 / 6 / 8** under the crosshair are the aim points for 200 / 400 / 600 / 800 m, and the **RNG** readout tells you the distance to whatever you're pointing at.

![Gunner sight](docs/screenshots/05-gunner-sight.png)

### Scoring

| Target | Points |
|---|---|
| Big board (close zone) | 10 / 25 / 50 (outer / middle / centre) |
| Small board (mid and far zones) | 20 / 50 / 100 |
| Pop-up target (up for 6 s, then another pops up) | 75 |
| Barrel stack | 40 |
| Moving target on a rail (far zone) | 150 |
| Drone dummy (flies loops 30–80 m up) | 200 |

These bonuses are applied in order:

1. Base points × **distance bonus** (1 + distance / 500). For example, 800 m gives ×2.6.
2. × **streak bonus** for hits in a row: the 2nd hit ×1.2, the 3rd ×1.5, the 4th and later ×2. A miss resets the streak.
3. **+50 first-shot bonus** if your first shell of the round hits.

![Hits and hit feed](docs/screenshots/04-hits-and-feed.png)

## Leaderboard

When a round ends, the results screen shows:

- score
- hits / shots
- accuracy
- longest hit
- best streak
- a breakdown by target type

If your score makes the top 10 for that difficulty, you can enter a name: up to 12 letters, numbers and spaces.

Scores are saved in your browser's `localStorage`, top 10 per difficulty. If storage is blocked (for example in some private windows), the board is kept in memory for the session and the game shows a notice. You can clear it in **Settings**, with a confirm step.

> **Note:** the leaderboard is **per browser**: scores stay on the device and browser where they were set. A shared online leaderboard would need a small backend (an API plus a database). That's a possible future option.

![Results and leaderboard](docs/screenshots/10-results.png)

## Graphics: High / Low

**Low** makes these changes to cut GPU and CPU work:

- fewer grass tufts (wider spacing and a smaller radius)
- no tree shadows
- a shorter draw distance with closer fog
- terrain switches to lower detail sooner
- the shadow map is redrawn every other frame

| High | Low |
|---|---|
| ![High](docs/screenshots/08-graphics-high.png) | ![Low](docs/screenshots/09-graphics-low.png) |

Performance techniques used:

- instanced grass, rocks and trees (trees have near/far detail levels)
- one shadow-casting light with a 2048 map that follows the tank
- terrain in 16 chunks, each with three detail levels
- static parts of the targets and the tank merged into a few meshes, about 110 draw calls per frame
- HUD canvases redrawn only when their contents change

## More screenshots

| | |
|---|---|
| ![Main menu](docs/screenshots/01-main-menu.png) | ![Range overview](docs/screenshots/06-range-overview.png) |
| ![Lake](docs/screenshots/07-lake.png) | ![Settings](docs/screenshots/11-settings.png) |

## Project layout

```
index.html              the game (HTML + CSS + JS in one file)
CLAUDE.md               the build brief
README.md               this file
docs/screenshots/       screenshots used above
tests/core.test.cjs     Node checks of the game logic (terrain, driving, turret, ballistics, targets, scoring, leaderboard)
tests/browser.cjs       headless-Chrome harness: serves the folder, loads the game, collects console errors, screenshots
tests/steps/*.cjs       browser scenarios (driving, aiming, cameras, shooting, targets, scoring, game flow,
                        leaderboard, HUD, audio, touch note, performance, 5-minute aim-bot run, README screenshots)
```

The game logic that doesn't need a browser sits in one block of `index.html` (between `@core-begin` and `@core-end`). The Node tests load that block straight from the file, so the game itself has no build step.

### Running the tests (development only)

```bash
node tests/core.test.cjs                  # all logic checks (or name a section: terrain, drive, ballistics, …)
```

The browser scenarios need Chrome and `puppeteer-core`. They are development tools, not part of the game:

```bash
npm i --no-save puppeteer-core
node tests/browser.cjs --gpu d3d11 --script tests/steps/targets.cjs
node tests/browser.cjs --gpu d3d11 --w 1920 --h 1080 --script tests/steps/perf.cjs        # High/Low performance
node tests/browser.cjs --gpu d3d11 --start menu --script tests/steps/aimbot.cjs          # 5-minute aim-bot run
```

## Notes

- Everything is fictional. The Ranger is a made-up design with no real tank model, army, insignia or brand; the only marking is a white "07". The range is a civilian target range with boards, barrels and drone dummies, and no people or animals.
- Units: 1 unit = 1 m. The tank is about 7 m × 3.5 m × 2.5 m.
