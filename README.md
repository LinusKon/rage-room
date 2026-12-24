# Rage Room

[![Play Rage Room. Glass letters divide a spray-painted living room on the left from flying bricks and debris on the right.](public/share.jpg)](https://linuskon.github.io/rage-room/)

**[Play Rage Room](https://linuskon.github.io/rage-room/)** · [Controls](#controls) · [Run locally](#run-locally) · [Credits](public/assets/licenses.txt)

Pick up the spray can to switch from drill to West Coast hip-hop. Spray a line across the desk and the mug. Hit the mug with the axe and watch the paint go with the pieces. Undo the hit, switch to the chainsaw and cut through the desk instead.

Rage Room is a first-person physics sandbox in a furnished apartment. It runs in your browser with Three.js and Rapier. No account, installation or API key required. Use a recent browser with **hardware-accelerated WebGL 2 and WebAssembly**. Play checks support before downloading the room. The game won’t run on a software renderer because it can overload the CPU.

If Chrome reports a graphics problem, check **Settings → System → Use graphics acceleration when available**, relaunch Chrome and open `chrome://gpu`. Look for **WebGL2: Hardware accelerated**. If the game reports a download problem instead, exit and reload the page.

The menu plays a 3.6 MB tour of the painted apartment. With reduced motion or software graphics, it uses a still image instead. If the browser blocks the intro, click the speaker to enable sound. Starting the game loads about 125 MB of game data. Radio tracks load on demand.

## Christmas Edition

[Play Christmas Edition](https://linuskon.github.io/rage-room/?edition=christmas) · [Start at 5B](https://linuskon.github.io/rage-room/?edition=christmas&start=5b)

Use the candy cane (1) to tip a candle by the tree. When the room catches fire, open the green front door with E, take the stairs and knock once on 5B. Watch the loading indicator. Bruno opens the door when the apartment is ready. Break through the side of the hot tub to send water through the ceiling and put out the fire downstairs. Face the attacker and hold B or right-click to block. Sidestep the kick, then counter. Look at Santa on the sofa and press B to box or E to let him go. On a touchscreen, tap Door, Knock, Box or Let go. Hold Block. Undo works on both floors, including the fire, the leak, the fight and the knock. Dialogue is always in English.

Hit a branch or trunk with the mallet (2) to topple any of the three trees. Hold the chainsaw (4) against the fallen trunk to cut it again. Upstairs, pull a coat off its hanger with the crowbar (3), or aim the mallet at the brass ring above the dinner table. Undo restores the chandelier and everything it crushed.

The TV fireplace is adapted from [Kaminfeuer by Larvis](https://commons.wikimedia.org/wiki/File:Kaminfeuer.webm). Both the loop and its brightness track are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The Christmas pack includes the credits and rights for its other media.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Move | W A S D. Hold Shift to run. |
| Jump | Space. Run toward the bed and jump onto the mattress. |
| Look | Mouse or arrow keys. Click to capture the mouse. |
| Choose a tool | Hold Q, move the mouse toward a tool, then release Q. Or press 1–6. |
| Use a tool | Click or press Enter. Hold for the chainsaw, drill or spray can. |
| Toggle fullscreen | Press F while playing or use the pause menu, where supported. |
| Choose a color and cap | Equip the can with 6. Hold E, move a little for a cap or farther for a color, then release E. Left/right change color and up/down change cap. |
| Open or close the front door | With any other tool, press E. |
| Pull fabric | With any other tool, hold E, move, then release. |
| Next track | Press R to skip to the next song on the current station. |
| Pause, undo or restart | Press Esc to open the menu. You can undo up to 16 actions. |

You can pause or exit while the room loads. Switching tabs pauses the game, including setup. Choose Resume to continue. Once the room opens, click inside it to capture the mouse. Esc releases it and never resumes the game.

If the browser resets its graphics connection, keep the tab visible while the room rebuilds. When **Graphics restored** appears, choose **Resume**. Your paint, damage and undo history stay in place. You can still choose **Exit** during recovery.

Both wheels keep the mouse captured. Release the key without moving to keep your selection. Press Esc to cancel and pause.

Paint stays on the surface for the whole session, even after it falls out of the 16-action undo history. Breaking a painted object carries the paint onto its pieces. Restarting the room or leaving the game clears it.

Keep the chainsaw or drill on a surface to work through it. The spray can only paints. Pick one of 20 fal colors on the outer ring. The inner ring goes from Needle for fine lines to Fat Boy for broad strokes. Hold still to make the paint drip. The hand shakes the can between long passes. Spray again to interrupt. A continuous pass takes one undo step, even across several objects.

On a touchscreen, drag the left stick to move and swipe the room to look around. Tap the tool icon to switch. Tap the swatch to choose paint and a cap, then tap Done. Aim with the dot, then tap to hit or hold and drag to paint.

The drill and West Coast stations each play three tracks. Put the spray can away to resume your drill track where you left off. The sound switch mutes music and effects together.

## Run locally

Use Node.js 24, npm and Python 3.11 or newer. The first setup downloads the [apartment pack](https://github.com/LinusKon/rage-room/releases/tag/apartment-v6) and [Christmas pack](https://github.com/LinusKon/rage-room/releases/tag/christmas-v2) from GitHub Releases and checks both SHA-256 sums before installing them in `content/`.

```sh
git clone https://github.com/LinusKon/rage-room.git
cd rage-room
npm ci
npm run assets
npm run dev
```

Open the local URL printed by Vite. If you already downloaded both packs, use `npm run assets -- /path/to/apartment-v6.zip /path/to/christmas-v2.zip` instead of `npm run assets`. When upgrading from an older pack, move the entire `content/` folder aside first. Mixing packs can include obsolete assets in a build.

`npm test` runs the physics, materials and controls tests. Both `npm run dev` and `npm run build` prepare the geometry in `packed/` from the installed pack. The browser downloads the whole room up front but unpacks hidden bricks and fragments only when needed. `npm run build` creates a static site in `dist/`. Serve it with `npm run preview` rather than opening the HTML as a file.

For local rendering tests without a GPU, `?software=1` explicitly permits software WebGL on loopback only. It can use substantial CPU. The public game ignores this option.

## How it works

- **[Game loop](src/game/play.js)** — A swing makes contact partway through its animation. Rigid bodies and fabric advance in fixed steps of 1/60 second. A held tool makes one undo entry for the entire pass.
- **[Physics](src/physics/structure.js)** — Joints connect furniture parts. A loose board can take its load with it. The impact point determines which pieces of a pane fall and which stay in the frame.
- **[Materials](src/materials/)** — Spray marks live on surfaces. The material shaders combine paint with wood grain, glaze, wear and exposed cuts.
- **[Textiles](src/textiles/)** — The fabric solver follows moving supports. Its small WebAssembly kernel ships with [the C source](src/textiles/cloth.c). To rebuild the kernel, run `npm run cloth` with Zig 0.15.2 on your path.
- **[Devices](src/devices/)** — A broken display exposes the layers behind the glass. A second hit can damage a different component.
- **[Rendering](src/render/)** — Daylight, contact shadows, reflections and the first-person hands share the game camera.

## License and credits

The original game source code is available under the [MIT License](LICENSE). Neither media pack, the music, artwork nor the fal mark is covered by that grant. Each pack has its own credits and media rights.

[Three.js](https://threejs.org/) is MIT-licensed. [Rapier](https://rapier.rs/) uses Apache-2.0. The surface shaders adapt [Gökay Aydoğan’s GLSL Studies](https://github.com/gokayfem/glsl-studies) and David Hoskins’ *Hash without Sine*. The menu theme and both radio stations use music made with Suno v6. See the [sound credits and third-party licenses](public/assets/licenses.txt) for the individual recordings and license texts.
