# Likeness, a character creator in Three.js

Open `index.html` through any web server (`npx http-server .`), not straight from the disk, because it loads its own files.

## What is in it
- `js/app.js` the screen: camera, panels, undo, saving, share codes, sculpting, photo mode, the finishing shot
- `js/ui.js` the controls and the contents of all 20 sections
- `js/model.js` the character recipe (one plain object), expressions, stances, light set-ups, shuffle, and the code that applies a recipe
- `js/presets.js` the twelve starter people
- `js/engine.js` loads the data and ties the parts below together
- `js/character.js` head and body shape, facial expressions, skeleton
- `js/skin.js`, `js/eyes.js`, `js/hair.js`, `js/strands.js`, `js/clothes.js` materials and generators
- `js/pipeline.js`, `js/glsl.js` the renderer: soft shadows, skin scattering, temporal supersampling, ground, colour grade
- `data/*.png` packed numbers (shapes, garments, environment light), wrapped as PNG so every web host serves them
- `data/thumbs.json` pictures for the buttons, rendered with this same engine

## Use a character in a game
`likeness.recipe()` in the browser console returns the current recipe. In your own Three.js page:

```js
import { createEngine } from './js/engine.js';
import { Model, fill } from './js/model.js';
const engine = await createEngine(canvas, { quality: 'high' });
const model = new Model(engine, await (await fetch('data/faces.json')).json());
model.r = fill(recipe);
await model.apply('all');
engine.pipe.resize(innerWidth, innerHeight);
engine.pipe.render({ moved: true });   // once per frame; the camera is engine.pipe.cam
```

`model.r.expr`, `model.r.pose` and `model.apply(['expr'])` / `model.apply(['pose'])` change the mood and stance.

## Checking speed
Add `#stats` to the address for a read-out. Click the read-out to time a frame. `#stats-drive` keeps a covered window drawing. Neither touches your saved characters.

## Sources
- Head shapes and expressions: ICT Face Model Light, USC Institute for Creative Technologies (MIT)
- Skin detail: "Infinite, 3D Head Scan" by Lee Perry-Smith, Infinite-Realities (CC BY 3.0, modified)
- Body and skeleton: Momentum Human Rig, Meta (Apache 2.0)
- Eye textures: HumanShaders by matmadness (MIT, textures CC BY 4.0, modified)
- Trainers: "Materials Variants Shoe", Shopify, from Khronos glTF Sample Assets (CC BY 4.0, refitted and recoloured)
- Leather shoes and boots: MakeHuman (CC0)
- Environment light and fabric scans: Poly Haven (CC0)
- three.js (MIT), Instrument Sans (OFL), AgX curve fit by Benjamin Wrensch after Troy Sobotka
