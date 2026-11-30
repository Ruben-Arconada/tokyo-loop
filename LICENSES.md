# Licenses and provenance — Japan Loop

(The repository, the URL and the package are still called `tokyo-loop`; the game is **Japan Loop**.)

## Third-party software

Japan Loop is built with [Three.js](https://threejs.org/) (v0.185.1), used under the MIT License:

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

No other runtime dependencies are used — see `package.json`.

## Bundled assets that are NOT generated at runtime

1. **Station announcements (PA)** — `public/audio/pa/*.m4a`, 18 files, produced by `scripts/build-pa.mjs`. These are pre-recorded clips made with speech synthesis. **Current status: recorded with macOS system voices** (Kyoko, Mónica, Samantha, through the `say` command). The macOS software licence restricts what the output of its system voices may be used for, so the clips are **pending replacement before any store release** — by a voice whose licence clearly permits distribution, or by a recorded speaker. Until then this is a known, open licensing item, not a cleared asset.
2. **App icons and the social preview image** — `public/icons/*.png`. Pre-rendered bitmap files supplied by the project owner, not drawn by code. Their provenance record is still to be written down here and must be completed before any store release.

## Generated in code

Everything else: all 3D geometry, the signage and cab textures (drawn to canvases at runtime), the station melodies, and the rest of the audio — motor, running noise, ambience, doors and effects — synthesized live with the Web Audio API. No third-party art, music, sound-effect or model files are bundled.

## Fonts

None are bundled. Signage and interface text are rendered with the fonts already installed on the device.
