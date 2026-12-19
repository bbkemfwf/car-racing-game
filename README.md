# Async Rush — Car Racing Game

A realistic browser racing game built with HTML5 Canvas and Web Audio.

## Features

- Realistic driving physics: acceleration, braking, drifting, tire grip
- Race mode with 3-lap races, lap times, and saved record times
- Time trial mode for chasing your personal best
- AI bot opponents with distinct skill levels
- Unlockable cars with different speed/acceleration/handling stats
- Progress bars for race progress and car unlocks
- Fully synthesized engine, tire screech, collision, and countdown sounds (Web Audio API, no external files)

## Playing

Open `index.html` in any modern browser. No build step or dependencies required.

Controls: **W/↑** throttle · **S/↓** brake · **A D/← →** steer · **SPACE** handbrake · **ESC** pause · **M** mute

## Tech

- `index.html` / `style.css` — UI, HUD, menus
- `game.js` — track spline, car physics, AI drivers, lap/record logic, Web Audio sound engine
- Progress (stars, unlocks, records) is saved to `localStorage`
