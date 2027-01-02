# Stage A port progress

Branch: `cursor/kumamon-cube-solver-372e`
Goal: faithful JS port of the frozen picture-mode pipeline. No accuracy work. Stage B not started.

## Status
- Frozen pipeline hash confirmed: `pipeline_frozen.py` sha256 `731b098b607317476243c08ec91bcd21b87a50cb748efc5ffa9b0b085462bbd0`.
- `cp4_recognizer_v1.py` and `cp4_recognizer_v2.py` were listed in `set2/freeze_sha256.txt` but were not in the uploaded archives. The scorer was reconstructed from the CP4/CP5 notes and checked against published predictions.
- Reconstructed Python scorer (Lab, HOG, 16×16 spatial NCC, 3%+8% crops, no lighting correction, no background penalty) on the provided warps:
  - set1 centers E C D F B A, orientation `[2,2,2,3,0,1]`, labels+rotations **54/54** vs `cp5_v1_pred.json`, best total 35.069 vs published 35.070
  - set2 centers D E A B C F, orientation `[2,2,0,2,0,0]`, labels+rotations **54/54** vs `set2/pred.json`
- Float scores are not identical to the missing original scorer, especially on set2. Acceptance is label parity.
- Original detector `cp1_method2.detect` reproduced `corners_method2.json` for face1.
- Next: port detection, warp, scoring, and assignment to JS; wire picture mode; measure parity, runtime, tests, and the set1 solve.

## Milestones
- [x] Scorer reconstructed and checked against published labels
- [ ] JS scoring parity on provided warps (set1 + set2)
- [ ] JS detection parity on raw photos
- [ ] Picture mode wired; candidates and piece alternatives exposed
- [ ] Runtime, existing tests, set1 73-move solve
- [ ] Review-net screenshots

## Notes
- Do not touch `main` or the live GitHub Pages site.
- Keep solid-mode capture upgrades.
- Passcode is unchanged and must not be printed.
- Deviation: original CP4 feature source files were missing, so the JS port follows the reconstructed scorer that reproduces the published labels.
