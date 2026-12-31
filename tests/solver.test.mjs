import { createRequire } from "module";
import { pathToFileURL } from "url";
import path from "path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const Cube = require(path.join(root, "vendor/cube.js"));
require(path.join(root, "vendor/solve.js"));
const Kuma = require(path.join(root, "src/engine.js"));

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log("ok  " + name);
  else {
    failed++;
    console.log("FAIL " + name + (detail ? " :: " + detail : ""));
  }
}

const solved = Kuma.solvedState();
check("solved picture", Kuma.pictureSolved(solved));
check("solved colors", Kuma.colorsOf(solved) === "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB");

const moved = Kuma.solvedState();
Kuma.applyMove(moved, "U");
check("U changes state", !Kuma.pictureSolved(moved));
Kuma.applyMove(moved, "U'");
check("U then U' restores", Kuma.pictureSolved(moved));

const colorMatch = (() => {
  const moves = [];
  for (const f of Kuma.FACES) for (const s of ["", "2", "'"]) moves.push(f + s);
  for (let n = 0; n < 30; n++) {
    const c = new Cube();
    const st = Kuma.solvedState();
    for (let k = 0; k < 20; k++) {
      const m = moves[(Math.random() * moves.length) | 0];
      c.move(m);
      Kuma.applyMove(st, m);
    }
    if (c.asString() !== Kuma.colorsOf(st)) return false;
  }
  return true;
})();
check("geometry matches cubejs colors", colorMatch);

Kuma.ensureSolver(Cube);
const gens = Kuma.buildGenerators();
check("center generators found", gens.length >= 12, "count " + gens.length);

const already = Kuma.solveState(Kuma.solvedState(), Cube);
check("solved cube needs no moves", already.ok && already.moves.length === 0, already.solution || already.error);

let okCount = 0;
let maxMoves = 0;
const trials = 24;
const t0 = Date.now();
for (let n = 0; n < trials; n++) {
  const st = Kuma.solvedState();
  const scr = Kuma.scrambleAlg(25);
  Kuma.applyAlg(st, scr);
  const cells = Kuma.cellsFromState(st);
  const res = Kuma.solveCells(cells, Cube);
  if (!res.ok) {
    console.log("  scramble failed", scr, res.error);
    continue;
  }
  const verify = Kuma.cloneState(st);
  Kuma.applyAlg(verify, res.solution);
  if (Kuma.pictureSolved(verify)) {
    okCount++;
    maxMoves = Math.max(maxMoves, res.moves.length);
  } else {
    console.log("  solution did not restore picture", scr, res.solution);
  }
}
check("random scrambles restore pictures", okCount === trials, okCount + "/" + trials + " maxMoves " + maxMoves + " ms " + (Date.now() - t0));

const bad = Kuma.cellsFromState(Kuma.solvedState());
bad[0] = { tile: bad[1].tile, rot: bad[0].rot };
const badRes = Kuma.solveCells(bad, Cube);
check("duplicate tile rejected", !badRes.ok);

const swappedCenter = Kuma.cellsFromState(Kuma.solvedState());
const tmp = swappedCenter[4];
swappedCenter[4] = swappedCenter[13];
swappedCenter[13] = tmp;
const centerRes = Kuma.solveCells(swappedCenter, Cube);
check("wrong centers rejected", !centerRes.ok);

console.log(failed ? "FAILED " + failed : "ALL PASSED");
process.exit(failed ? 1 : 0);
