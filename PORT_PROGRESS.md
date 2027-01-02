# Stage A port progress

Branch: `cursor/kumamon-cube-solver-372e`
Status: Stage A complete. Stage B not started. `main` and the live GitHub Pages site were not changed.

## What landed
- `src/recognize.js`: detection, 600×600 warp, scoring, Hungarian center assignment, 4096-orientation search, piece assignment, confidence, per-cell candidates, per-piece alternatives.
- Picture mode uses that pipeline. Solid-mode capture upgrades are unchanged.
- Frozen reference PNGs are in `assets/recognize/` and embedded by `tools/build.py`.
- Album photos are decoded with `colorSpaceConversion: "none"` so browser pixels match the Pillow decode used by the frozen pipeline. The photos carry an ICC profile; the default browser decode shifted colors and broke set1.

## Measurements
Warp parity, provided 600×600 warps, identity+rotation:
- set1 vs `cp5_v1_pred.json`: 54/54. Centers E C D F B A. Orientation `[2,2,2,3,0,1]`.
- set2 vs `set2/pred.json`: 54/54. Centers D E A B C F. Orientation `[2,2,0,2,0,0]`.

Detection parity, raw photos, browser decode + canvas limit of the long side to 1600, then JS detect/warp/recognize:
- set1: 54/54
- set2: 54/54
- Node corner deltas versus the frozen detector, after the same 1600 limit is not applied and the full photo is used: face1 7.40 px, face2 24.25, face3 2.56, face4 6.92, face5 16.22, face6 0.00, face7_rotated 0.00, s2face1 0.00, s2face2 7.72, s2face3 10.77, s2face4 28.06, s2face5 2.56, s2face6 0.00. Those Node warps also produced 54/54 on both six-face sets.

Runtime, headless Chromium, CPU throttle 4×, phone viewport, reference features already prepared:
- set1 full 6-face recognition: 11.76 s
- set2 full 6-face recognition: 11.78 s
- Target was under 10 s. Measured time is above that target.

Existing tests:
- `node tests/solver.test.mjs`: ALL PASSED
- `node tests/solid.test.mjs`: ALL PASSED

Set1 solve through `engine.js`: 73 moves, `pictureSolved` true, center orientations all 0.

## Deviations
- `cp4_recognizer_v1.py` and `cp4_recognizer_v2.py` were not in the uploaded archives. The scorer was reconstructed from the CP4/CP5 notes. Published labels and rotations match. Absolute scores are close on set1 and not identical on set2.
- Browser photos are limited to a 1600 px long side before detection. The frozen script detects on the full photo and warps a Lanczos image whose long side is at most 1600. Label parity still holds.
- Full 6-face recognition on the throttled browser measured about 11.8 s, above the 10 s target.

## Screenshots
- `/opt/cursor/artifacts/set1_review_net_phone.png`
- `/opt/cursor/artifacts/set2_review_net_phone.png`

## Stage B
- B1 passed: picture review shows one photo face at a time. set1 and set2 each render 6 faces × 9 cells, and the displayed picks match the published labels and rotations 54/54.
- Screenshots: `/opt/cursor/artifacts/b1_set1_face1_review.png`, `/opt/cursor/artifacts/b1_set2_face1_review.png`
- B2 passed.
  - All-correct path: 6 taps of 「這面都對」 reached a verified solve. set1 73 moves, set2 122 moves.
  - Corrupted path: 4 injected errors per set, including a wrong rotation and a swapped pair. One picker tap fixed the first error; constrained reassignment restored the other three. Final match 54/54 on both sets, then a verified solve.
  - Taps per injected error: set1 `[1,0,0,0]`, set2 `[1,0,0,0]`. Target was 1 tap per error; later errors needed 0 extra taps because reassignment restored them.
- B3 passed: `tests/solver.test.mjs`, `tests/solid.test.mjs`, and `tests/review.test.mjs` all passed.
- Optional recognition speedup was not started.
- Screenshots: `/opt/cursor/artifacts/b2_face_review.png`, `/opt/cursor/artifacts/b2_picker.png`
