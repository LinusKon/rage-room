# Rage Room

[![An axe splits a desk in a sunlit bedroom. A notebook flies across the room.](public/share.jpg)](https://linuskon.github.io/rage-room/)

**[Play Rage Room](https://linuskon.github.io/rage-room/)** · [Controls](#controls) · [Run locally](#run-locally) · [Credits](public/assets/licenses.txt)

Spray a line across the desk and the mug. Hit the mug with the axe and watch the paint go with the pieces. Undo the hit, switch to the chainsaw and cut through the desk instead.

Rage Room is a first-person physics sandbox in a furnished apartment. It runs in your browser with Three.js and Rapier. No account, installation or API key required. Use a recent browser with WebGL 2 and WebAssembly. The first visit loads about 120 MB of game data.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Move | W A S D |
| Look | Mouse or arrow keys. Click to capture the mouse. |
| Choose a tool | Hold Q, point and release, or press 1–6 |
| Use a tool | Click or press Space. Hold for the chainsaw, drill or spray can. |
| Toggle fullscreen | Press F while playing or use the pause menu, where supported. |
| Open or close the front door | Press E |
| Pull fabric | Hold E, move, then release |
| Pause, undo or restart | Press Esc to open the menu. You can undo up to 16 actions. |

Keep the chainsaw or drill on a surface to work through it. The spray can only paints. Hold it still against a wall to make the paint drip. A continuous pass takes one undo step, even across several objects.

On a touchscreen, drag the left stick to move and swipe the room to look around. Tap the tool icon to switch. Aim with the dot, then tap to hit or hold and drag to paint.

## Run locally

Use Node.js 24, npm and Python 3.11 or newer. The first setup downloads the [apartment pack](https://github.com/LinusKon/rage-room/releases/tag/apartment-v1) from GitHub Releases and verifies its SHA-256 before installing it in `content/`.

```sh
git clone https://github.com/LinusKon/rage-room.git
cd rage-room
npm ci
npm run assets
npm run dev
```

Open the local URL printed by Vite. If you already downloaded the pack, use `npm run assets -- /path/to/apartment-v1.zip` instead of `npm run assets`.

`npm test` runs the physics, materials and controls tests. `npm run build` creates a static site in `dist/`. Serve it with `npm run preview` rather than opening the HTML as a file.

## How it works

- **[Game loop](src/game/play.js)** — A swing makes contact partway through its animation. Rigid bodies and fabric advance in fixed steps of 1/60 second. A held tool makes one undo entry for the entire pass.
- **[Physics](src/physics/structure.js)** — Joints connect furniture parts. A loose board can take its load with it. The impact point determines which pieces of a pane fall and which stay in the frame.
- **[Materials](src/materials/)** — Spray marks live on surfaces. The material shaders combine paint with wood grain, glaze, wear and exposed cuts.
- **[Textiles](src/textiles/)** — The fabric solver follows moving supports. Its small WebAssembly kernel ships with [the C source](src/textiles/cloth.c). To rebuild the kernel, run `npm run cloth` with Zig 0.15.2 on your path.
- **[Devices](src/devices/)** — A broken display exposes the layers behind the glass. A second hit can damage a different component.
- **[Rendering](src/render/)** — Daylight, contact shadows, reflections and the first-person hands share the game camera.

## License and credits

The original game source code is available under the [MIT License](LICENSE). The apartment pack, music and artwork are not covered by that grant. The pack includes its own credits and is provided for use with Rage Room.

[Three.js](https://threejs.org/) is MIT-licensed. [Rapier](https://rapier.rs/) uses Apache-2.0. The surface shaders adapt [Gökay Aydoğan’s GLSL Studies](https://github.com/gokayfem/glsl-studies) and David Hoskins’ *Hash without Sine*. Music was created in collaboration with ElevenLabs (Eleven Music). See the [sound credits and third-party licenses](public/assets/licenses.txt) for the individual recordings and license texts.
