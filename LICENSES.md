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

**App icons and the social preview image** — `public/icons/*.png`. Pre-rendered bitmap files supplied by the project owner, not drawn by code. The 512 px file was introduced in `d246056` and revised in `1c3bcf0` and `1548c19`. The owner-supplied source image is kept outside Git as `assets/tokyo-loop-app-icon.png` (SHA-256 `a2d94b9e741a5c656096d3b57340dadca5bb08e3d05f198dfba4f8f6d06c3d22`). Archive the author and distribution permission for the icons and social image before submission. A source hash alone does not establish those rights.

### Station announcements in 0.3.0

The 31 MP3 files in `src/audio/announcements/` contain 130 new phrases scripted for Japan Loop. They were rendered locally with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) using `jf_alpha` (Japanese), `em_alex` (Spanish) and `af_heart` (US English). The model card identifies the weights as Apache-2.0. The game ships the rendered audio and a timing index. It does not include the inference software, model or voice embeddings.

The offline recipe is [render-announcements.py](scripts/audio/render-announcements.py). It uses the two [ONNX v1.0 release files](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0). Their SHA-256 digests are recorded to identify the inputs.

| File | SHA-256 |
| --- | --- |
| `kokoro-v1.0.onnx` | `7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5` |
| `voices-v1.0.bin` | `bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d` |

Before commercial submission, archive the applicable voice and model terms and review distribution rights for the rendered speech.

## Generated in code

The game draws its own 3D geometry, signage and cab textures at runtime. The Web Audio API synthesizes the original station melodies, motor, wheels, ambience, doors and other effects.

## Retired station recordings

The web and store builds exclude the spoken announcements made with Apple’s macOS system voices (Kyoko, Mónica and Samantha). Both builds retain the original welcome fanfare, station melodies and nonverbal chimes. Earlier versions may contain the recordings. **Do not redistribute those recordings.**

## Fonts

None are bundled. Signage and interface text are rendered with the fonts already installed on the device.
