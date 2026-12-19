# Async Rush — Car Racing Game

A first-person browser racing game with a Forza-inspired cockpit, built with HTML5 Canvas and Web Audio. No dependencies, no build step.

## Features

- **First-person cockpit view**: pseudo-3D concrete road rendering with long straight sections, concrete shoulders, distance fog, sky, sun and clouds
- **Detailed dashboard**: branded three-spoke steering wheel, tachometer, circular speedometer, gear indicator, center screen and RPM shift lights
- **Concrete roadside world**: barriers, tire stacks, corner chevron signs, billboards, and a start/finish gantry
- **Race mode**: 3 laps against 3 AI bots with corner-speed logic, braking lights and subtle rubber-banding
- **Time trial mode**: persistent best-lap and best-race records (localStorage, per browser)
- **5 unlockable cars**: Rusty Hatch → Street Coupe → Muscle Car → Supercar → Hypercar, unlocked with stars earned from race positions
- **Owner mode**: toggle in the Garage to unlock every car instantly
- **Progress bars**: race progress, RPM, and unlock progress
- **Fully synthesized audio**: RPM/gear-based engine note, tire screech on drifts, crash impacts, countdown beeps — no audio files
- **Live HUD**: position, lap, current/last/best/total times, minimap with car dots
- Animated first-person flyover of the track behind the menus

## Playing

Open `index.html` in any modern browser, or serve the folder with any static file server.

Controls: **W/↑** throttle · **S/↓** brake · **A D/← →** steer · **SPACE** handbrake · **ESC** pause · **M** mute

## Tech

- `index.html` / `style.css` — UI, HUD, menus
- `game.js` — track spline, car physics, AI drivers, pseudo-3D projection renderer, cockpit, Web Audio sound engine
- `tests/logic.test.cjs` — Node smoke tests for the pure logic (run with `node tests/logic.test.cjs`)
- Progress (stars, unlocks, records) is saved to `localStorage` — each browser has its own save
