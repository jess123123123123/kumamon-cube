# Stage A port progress

Branch: `cursor/kumamon-cube-solver-372e`
Goal: faithful JS port of the frozen picture-mode pipeline. No accuracy work. Stage B not started.

## Status
- 2027-01-02: started Stage A.
- Frozen pipeline hash confirmed: `pipeline_frozen.py` sha256 `731b098b607317476243c08ec91bcd21b87a50cb748efc5ffa9b0b085462bbd0`.
- Archives extracted under `/tmp/kumamon_port/` (not committed).
- Blocker found: `pipeline_frozen.py` imports `cp4_recognizer_v1` (`rgb_to_lab`, `rotate_cw`, `POS`) and `cp4_recognizer_v2` (`features`, `score_pair`). Those two files are not in the uploaded archives. `set2/freeze_sha256.txt` records their hashes:
  - cp4_recognizer_v1.py `7dc0d624af2fc0692690c1f9ee08c09313656b11a382cb53f7df75121b564734`
  - cp4_recognizer_v2.py `6369fb778f7570004d2cc3474f0e4688d2cd591412b9c065c6fbc6f67e712ce7`
- Next: reconstruct the v2 scorer from `research.md` / `PROGRESS.md` and match published set2 `center_scores`. If two reconstruction attempts cannot reproduce the published scores, stop and report.

## Milestones
- [ ] Scorer reconstructed and checked against published center scores
- [ ] JS scoring parity on provided warps (set1 + set2)
- [ ] JS detection parity on raw photos
- [ ] Picture mode wired; candidates and piece alternatives exposed
- [ ] Runtime, existing tests, set1 73-move solve
- [ ] Review-net screenshots

## Notes
- Do not touch `main` or the live GitHub Pages site.
- Keep solid-mode capture upgrades.
- Passcode is unchanged and must not be printed.
