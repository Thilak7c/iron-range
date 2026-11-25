# Build prompt — "Iron Range" (3D tank target-practice game)

Build a single-file 3D browser game: the player drives a tank across a realistic-looking open terrain using the keyboard and mouse, aims the turret and gun, and shoots targets at different distances for points. Scores go onto a leaderboard.

**Build the whole game in one run.** Work through the build order in section 9 in sequence: finish each part, test it, fix it, commit it, then move to the next. Don't stop to ask me between parts. If something is blocked or needs a big spec change, choose the simplest option that fits this spec, note it, and keep going. At the end, give me ONE report (see section 10).

Save this file as `CLAUDE.md` in the project folder first.

---

## 0. Setup and hard rules

- **Output:** `index.html` (HTML, CSS and JS inline), `README.md`, `CLAUDE.md`. Run it with `npx serve .`.
- **3D:** Three.js from a CDN through an import map, pinned to one version (`three@0.160.0`). You may use the same version's `examples/jsm` add-ons (e.g. `BufferGeometryUtils`, `Sky`, `Water` if useful). No other libraries, no build step, no npm packages.
- **Everything generated in code:** terrain, textures (canvas-generated), models and sounds (Web Audio, synthesised). No external models, image files, audio files or fonts.
- **Fictional only:** the tank is a generic, made-up design called **"Ranger"**. Don't copy any real tank model, army, country insignia, unit badge or brand. The range is a civilian-style **target practice range**. Targets are boards, barrels and drone dummies; there are no people or animals.
- **Desktop-first:** keyboard plus mouse. On touch-only devices, show a friendly message: "Best played with a keyboard and mouse."
- **Performance:** steady 60 fps on a mid-range laptop with integrated graphics (e.g. Intel Iris Xe) at 1920×1080. Use instancing for grass, rocks and trees, merge static meshes, use one shadow-casting light (2048 map) and level-of-detail where easy. Include a **Graphics: High / Low** toggle (Low: fewer grass instances, no shadows on vegetation, shorter draw distance).
- **Code style:** readable, constants at the top (speeds, gravity, reload time, scoring), plain functions and objects, a simple state machine for the game flow.
- **Units:** 1 unit = 1 metre. The tank is about 7 m long, 3.5 m wide and 2.5 m tall.

---

## 1. WORLD — the terrain and range

**Terrain** (about 2 km × 2 km, realistic-looking within single-file limits):
- A heightmap from layered noise (fBm plus ridged noise, written in code with a seeded random so it's the same every time): rolling hills, a valley, a ridge line and a flat-ish central plain where the player starts.
- Colour by height and slope: grass on flat ground, dirt and dry grass on gentle slopes, rock on steep slopes, sand near water. Blend smoothly using vertex colours plus a canvas-generated detail texture (noise) tiled at close range for realism up close.
- **Water:** one small lake in the valley (simple reflective/animated water plane). The tank can't drive into deep water; shallow edges just slow it down.
- **Vegetation:** instanced grass tufts near the camera (they fade out with distance), instanced low-poly trees in clusters on the hills, and scattered rocks and boulders that block the tank (simple collision with circle colliders).
- **Atmosphere:** physically based sky (the three.js `Sky` add-on), sun at a nice angle, distance fog that matches the sky colour, soft shadows.
- **Dirt tracks:** 2–3 worn dirt paths connecting the start area to the target zones (painted into the terrain colours).
- **World edge:** a soft boundary. Beyond 950 m from the centre the tank is gently stopped and a message says "Edge of the range".

**Range areas:**
- **Start pad:** a concrete pad with a small control tower and a flag.
- **Target zones** at clear distances from the start pad, each with a sign showing its distance:
  - **Close zone (100–200 m):** big static target boards.
  - **Mid zone (300–500 m):** smaller boards, pop-up targets and stacks of barrels.
  - **Far zone (600–900 m):** small boards on hillsides and moving targets on rails.
  - **Sky targets:** slow drone dummies (simple quad shapes with blinking lights) that fly in loops at 30–80 m height in the mid zone.
- Distance marker posts every 100 m along the main track.

---

## 2. THE TANK

- **Model** (built from boxes, cylinders and extruded shapes):
  - hull with sloped front armour
  - two tracks, each with road wheels and a canvas-textured track belt
  - a turret that rotates on top of the hull
  - a gun barrel with a muzzle brake, which goes up and down
  - a commander's hatch, small antenna, headlights and exhaust
  - colour: olive green with subtle canvas-noise weathering (no insignia, just a white number "07" on the turret side)
- **Ground following:** sample the terrain height at 4 points under the tracks to set the hull's height, pitch and roll smoothly. The tank tilts on slopes, and its speed drops on steep uphills. Max climbable slope ~30°, beyond which it can't climb.
- **Track animation:** each side's wheels and belt texture scroll at that side's speed (they turn in opposite directions when pivoting on the spot).
- **Effects:**
  - dust particles from the tracks when moving
  - exhaust puffs that grow when accelerating
  - track marks left in the terrain (a decal trail that fades after ~20 s)
  - gentle hull rock when braking and accelerating

---

## 3. CONTROLS

**Keyboard (hull):**
| Key | Action |
|---|---|
| W / ↑ | Forward (accelerate) |
| S / ↓ | Reverse |
| A / ← | Turn hull left (pivots on the spot when stationary) |
| D / → | Turn hull right |
| Shift | Boost (faster, limited by a refilling boost bar) |
| Space | Brake |
| Q / E | Rotate turret left/right (keyboard alternative to the mouse) |
| R / F | Raise / lower gun (keyboard alternative) |
| C | Switch camera (Chase ↔ Gunner sight) |
| Tab | Show leaderboard |
| Esc | Pause menu |

**Mouse (turret and gun):**
- Click the game to lock the pointer (Pointer Lock API), with a clear hint "Click to take control".
- **Mouse left/right:** the turret turns toward the aim, at a limited speed (turret traverse ~30°/s, so it feels heavy). Show a small indicator of where the turret points compared with the hull.
- **Mouse up/down:** gun elevation from −8° to +20°, rate-limited.
- **Left click:** fire. **Right click (hold):** zoom the gunner sight (2× / 4× steps with the scroll wheel while zoomed).
- **Mouse sensitivity slider** and an **"Invert Y"** option in settings.

**Movement feel:**
- Top speed ~45 km/h forward and ~15 km/h reverse.
- Smooth acceleration and braking (no instant stops), and a light skid on turns at speed.
- Collisions with rocks, trees and the control tower: the tank stops and slides off smoothly (no getting stuck).

---

## 4. SHOOTING

- **Shell:** a real ballistic arc. It leaves the muzzle at ~400 m/s (a game-tuned value) with gravity, so distant targets need the gun aimed higher. Add a small amount of wind drift only on the Hard difficulty.
- **Firing effects:**
  - muzzle flash and smoke ring
  - the barrel slides back and returns (recoil)
  - the hull rocks back slightly
  - a short camera shake
  - a synthesised "boom" sound
- **Reload:** 3 s, shown as a circular reload bar at the crosshair. You can't fire while reloading.
- **Ammo:** 20 shells per round. A pickup crate at the start pad refills ammo (only in Free Drive mode).
- **Impact:** a dirt explosion with debris particles and a small scorch decal on the ground, and a "thud" sound delayed by the distance (sound travels at ~343 m/s, so far hits are heard later — a nice touch).
- **Aiming help:**
  - **Gunner sight view:** a scope overlay with range marks (stadia lines for 200/400/600/800 m) and a crosshair.
  - **Rangefinder:** a readout of the distance to whatever the crosshair points at (raycast to terrain and targets).
  - On **Easy** difficulty, a faint predicted impact marker shows where the shell will land.
- **Hit detection:** step the shell each frame (with sub-steps so fast shells don't skip through thin targets), and raycast or segment-test against target hit volumes and the terrain.

---

## 5. TARGETS AND SCORING

**Target types:**
| Target | Where | Behaviour | Base points |
|---|---|---|---|
| Big board (round bullseye with 3 rings) | Close zone | Static | 10 / 25 / 50 (outer / middle / centre) |
| Small board | Mid and far zones | Static | 20 / 50 / 100 |
| Pop-up target | Mid zone | Pops up for 6 s, then drops; another pops up elsewhere | 75 |
| Barrel stack | Mid zone | Barrels scatter with simple physics | 40 |
| Moving target | Far zone | Slides back and forth on a rail | 150 |
| Drone dummy | Sky over the mid zone | Flies slow loops | 200 |

**Point multipliers:**
- **Distance bonus:** × (1 + distance / 500), e.g. a hit at 800 m earns 2.6×.
- **Streak bonus:** hits in a row without a miss: ×1.2, ×1.5, ×2 (capped). A miss resets it.
- **First-shot bonus:** +50 if the first shell of the round hits.

**Hit feedback:**
- the board tilts and falls, then resets after 10 s
- floating points text, e.g. "+130 (Centre! 520 m ×2.04)"
- a hit marker flash and a "ding" sound
- the score ticks up

**Game modes:**
- **Range Challenge (main mode):** 3 minutes and 20 shells; score as much as possible. Targets are spread across all zones, so the player has to drive to good positions. When time or ammo runs out, show the results screen.
- **Free Drive:** no timer, unlimited ammo from the crate, practise freely. Scores don't go on the leaderboard.
- **Difficulty:** Easy (impact marker, no wind), Normal, Hard (wind, smaller hit rings, faster moving targets).

---

## 6. LEADERBOARD

- **Results screen:** final score, hits / shots, accuracy %, longest hit (m), best streak, and a breakdown by target type.
- **Name entry:** max 12 characters, letters, numbers and spaces only (trim and sanitise; never insert raw text as HTML).
- **Local leaderboard:** top 10 per difficulty, saved in `localStorage` (wrap every read and write in try/catch; if storage isn't available, keep it in memory and show a small notice). Columns: rank, name, score, accuracy, longest hit, date.
- **Viewing:** Tab during play shows the leaderboard as an overlay; it's also on the main menu.
- Highlight the player's new entry, and add a "New best!" celebration when they get first place.
- **Clear leaderboard** button in settings (with a confirm step inside the game UI; don't use `window.confirm`).
- Note in README: the leaderboard is per browser. A shared online leaderboard would need a small backend (future option).

---

## 7. CAMERAS AND HUD

**Cameras:**
- **Chase cam (default):** behind and above the tank, smoothly following the hull. It looks toward the turret's aim and never goes inside the terrain (raise it if blocked).
- **Gunner sight:** looks through the gun with a scope overlay and zoom steps. The barrel isn't visible in this view.
- **Results cam:** a slow orbit around the tank on the results screen.

**HUD** (clean, semi-transparent, military-style but friendly):
- **Top-left:** score, time left, streak multiplier.
- **Top-centre:** compass strip showing hull heading, with a turret direction marker.
- **Top-right:** a mini-map (top-down, rendered from the heightmap once to a canvas) showing the tank arrow, the turret direction cone and target icons by zone.
- **Bottom-left:** speed (km/h), boost bar, a hull/turret outline showing turret angle.
- **Bottom-right:** ammo count, reload ring, gun elevation (°), rangefinder distance.
- **Centre:** crosshair (it changes colour when on a target in range).
- **Hit feed:** short list of recent hits with points.
- **Menus:** main menu (Play Range Challenge, Free Drive, Difficulty, Leaderboard, Settings, Controls help); pause menu (Esc); settings (sensitivity, invert Y, graphics High/Low, master volume, clear leaderboard); controls help screen with a keyboard diagram.

---

## 8. AUDIO (Web Audio, synthesised, no files)
- engine hum whose pitch follows speed
- track rumble when moving
- cannon boom with a low thump
- reload clunk at the end of the reload
- impact thud, delayed by distance
- target-hit ding
- UI clicks
- master volume plus mute (M key)

---

## 9. BUILD ORDER (do all, in order; test and commit after each)
1. Scene, renderer, sky, sun, fog, Graphics High/Low setting.
2. Terrain heightmap, colouring, detail texture, water, world edge.
3. Vegetation and rocks (instanced), dirt tracks, start pad, tower, distance posts, zone signs.
4. Tank model, static on the start pad.
5. Driving: keyboard controls, ground following, pitch and roll, slope limits, collisions, track animation, dust, exhaust, track marks.
6. Mouse aiming: pointer lock, turret traverse, gun elevation, keyboard alternatives, sensitivity and invert Y.
7. Cameras: chase cam with terrain avoidance, gunner sight with zoom and range marks, rangefinder.
8. Shooting: ballistic shells, sub-step hit detection, reload, ammo, muzzle and impact effects, recoil.
9. Targets: all 6 types with their behaviours, hit zones and reset logic.
10. Scoring: points table, distance, streak and first-shot bonuses, floating text, hit feed.
11. Game flow: main menu, Range Challenge (3 min / 20 shells), Free Drive, difficulty, pause, results screen.
12. Leaderboard: name entry, localStorage top 10 per difficulty, Tab overlay, clear option.
13. HUD complete: compass, mini-map, all readouts.
14. Audio.
15. Polish and performance: profiling, LOD and instancing tune-up, Low graphics preset, touch-device message, README with controls and screenshots in `docs/screenshots/`.

After each part:
- run headless Chrome (start a local server, check the console for errors, take a screenshot, stop the server)
- run Node checks where it makes sense (e.g. ballistics: a shell fired at +5° lands at the expected distance ±2%; the tank never sinks below or floats above the terrain more than 0.2 m; no target spawns inside terrain or rocks)
- commit as "Part N: <name>"

---

## 10. FINAL REPORT (once, at the end)
- what each part added
- every change from this spec, clearly flagged
- test results (console errors, ballistic accuracy table, tank ground-contact check, a 5-minute automated Range Challenge run with a scripted aim bot that confirms scoring and the leaderboard)
- performance on High and Low (draw calls, triangles, frame time at 1920×1080)
- screenshots
- the "Done when" checklist below, with pass/fail

## 11. Done when
- [ ] Opens from one `index.html` with no console errors.
- [ ] The tank drives smoothly on the terrain with WASD/arrows, tilts on slopes, can't climb cliffs or drive into deep water, and never gets stuck on rocks.
- [ ] The mouse aims the turret and gun with pointer lock; the keyboard alternatives work; sensitivity and invert Y work.
- [ ] Shells follow a visible arc; far targets need a higher aim; the reload and ammo limits work.
- [ ] All 6 target types work and score correctly with distance, streak and first-shot bonuses.
- [ ] A Range Challenge round ends on time or ammo and shows a results screen.
- [ ] The leaderboard saves the top 10 per difficulty across page reloads, and names are sanitised.
- [ ] Chase cam, gunner sight with zoom, rangefinder, mini-map and HUD all work.
- [ ] 60 fps on High on a mid-range laptop; Low is clearly faster.
- [ ] No real tank models, armies, insignia or brands anywhere.
