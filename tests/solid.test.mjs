import { createRequire } from "module";
import path from "path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const Cube = require(path.join(root, "vendor/cube.js"));
require(path.join(root, "vendor/solve.js"));
const Solid = require(path.join(root, "src/solid.js"));

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log("ok  " + name);
  else {
    failed++;
    console.log("FAIL " + name + (detail ? " :: " + detail : ""));
  }
}

Cube.initSolver();

check("solved solid needs no moves", (() => {
  const res = Solid.solveSolid(Solid.solvedColors(), Cube);
  return res.ok && res.moves.length === 0;
})());

const scrambleCount = 48;
let solvedCount = 0;
let moveSum = 0;
let maxMoves = 0;
const t0 = Date.now();
for (let n = 0; n < scrambleCount; n++) {
  const cube = new Cube();
  let prev = "";
  for (let k = 0; k < 25; k++) {
    let face;
    do { face = "URFDLB"[Math.floor(Math.random() * 6)]; } while (face === prev);
    prev = face;
    cube.move(face + ["", "2", "'"][Math.floor(Math.random() * 3)]);
  }
  const colors = cube.asString();
  const res = Solid.solveSolid(colors, Cube);
  if (!res.ok) {
    console.log("  scramble failed", res.error);
    continue;
  }
  const verify = Cube.fromString(colors);
  if (res.solution) verify.move(res.solution);
  const replay = Solid.applyColorAlg(colors, res.solution);
  if (verify.isSolved() && replay === Solid.solvedColors()) {
    solvedCount++;
    moveSum += res.moves.length;
    maxMoves = Math.max(maxMoves, res.moves.length);
  } else {
    console.log("  solution did not solve", res.solution);
  }
}
const avgMoves = solvedCount ? moveSum / solvedCount : 0;
check(
  "random solid scrambles solve",
  solvedCount === scrambleCount,
  solvedCount + "/" + scrambleCount + " avg " + avgMoves.toFixed(2) + " max " + maxMoves + " ms " + (Date.now() - t0)
);
console.log("solid average moves " + avgMoves.toFixed(2) + " over " + solvedCount + " scrambles, max " + maxMoves);

const solved = Solid.solvedColors();
check("wrong color count rejected", Solid.validateSolid("R" + solved.slice(1)).includes("9 格"));
check("twisted corner rejected", Solid.validateSolid(twistCorner(solved)).includes("扭轉"));
check("flipped edge rejected", Solid.validateSolid(flipEdge(solved)).includes("翻面"));
check("swapped edges rejected", Solid.validateSolid(swapEdges(solved)).includes("排列"));

function twistCorner(str) {
  const a = str.split("");
  const idx = [8, 9, 20];
  const t = a[idx[0]];
  a[idx[0]] = a[idx[2]];
  a[idx[2]] = a[idx[1]];
  a[idx[1]] = t;
  return a.join("");
}
function flipEdge(str) {
  const a = str.split("");
  const t = a[7];
  a[7] = a[19];
  a[19] = t;
  return a.join("");
}
function swapEdges(str) {
  const a = str.split("");
  for (const [x, y] of [[7, 5], [19, 10]]) {
    const t = a[x];
    a[x] = a[y];
    a[y] = t;
  }
  return a.join("");
}

const SCHEMES = [
  { name: "western", colors: { U: [244, 244, 240], R: [196, 28, 38], F: [24, 150, 72], D: [242, 206, 32], L: [236, 124, 26], B: [32, 84, 188] } },
  { name: "japanese", colors: { U: [242, 206, 32], R: [32, 84, 188], F: [196, 28, 38], D: [244, 244, 240], L: [24, 150, 72], B: [236, 124, 26] } }
];

function clampByte(v) { return Math.max(0, Math.min(255, Math.round(v))); }

function paintFace(faceColors, opt) {
  const size = 180;
  const data = new Uint8ClampedArray(size * size * 4);
  const cell = size / 3;
  for (let i = 0; i < 9; i++) {
    const rgb = faceColors[i];
    const r0 = Math.floor(i / 3), c0 = i % 3;
    for (let y = Math.floor(r0 * cell); y < Math.floor((r0 + 1) * cell); y++) {
      for (let x = Math.floor(c0 * cell); x < Math.floor((c0 + 1) * cell); x++) {
        const edge = x < c0 * cell + 3 || y < r0 * cell + 3 || x > (c0 + 1) * cell - 4 || y > (r0 + 1) * cell - 4;
        const noise = ((x * 13 + y * 7 + i * 3) % 9) - 4;
        const base = edge ? [28, 28, 28] : rgb;
        const o = (y * size + x) * 4;
        data[o] = clampByte(base[0] * opt.gain * opt.wb[0] + opt.lift + noise);
        data[o + 1] = clampByte(base[1] * opt.gain * opt.wb[1] + opt.lift + noise);
        data[o + 2] = clampByte(base[2] * opt.gain * opt.wb[2] + opt.lift + noise);
        data[o + 3] = 255;
      }
    }
  }
  return data;
}

function scrambleFaces(scheme) {
  const cube = new Cube();
  cube.move("R U F' D2 L B R' U2");
  const str = cube.asString();
  const faces = [];
  for (let f = 0; f < 6; f++) {
    const cells = [];
    for (let i = 0; i < 9; i++) cells.push(scheme.colors[str[f * 9 + i]]);
    faces.push(cells);
  }
  return { faces, str };
}

const LIGHTS = [
  { name: "normal", gain: 1, lift: 0, wb: [1, 1, 1] },
  { name: "dim", gain: 0.62, lift: 0, wb: [1, 1, 1] },
  { name: "bright", gain: 1.18, lift: 8, wb: [1, 1, 1] },
  { name: "warm", gain: 1, lift: 4, wb: [1.14, 1.0, 0.84] },
  { name: "cool", gain: 0.95, lift: 0, wb: [0.88, 1.0, 1.16] },
  { name: "warm-dim", gain: 0.7, lift: 0, wb: [1.16, 0.98, 0.82] }
];

let classOk = 0;
let classTotal = 0;
for (const scheme of SCHEMES) {
  const packed = scrambleFaces(scheme);
  for (const light of LIGHTS) {
    const samples = packed.faces.map((face) => Solid.sampleFace(paintFace(face, light), 180));
    const classified = Solid.classifyScan(samples);
    const got = Solid.facesToString(classified.cells);
    classTotal++;
    if (got === packed.str) classOk++;
    else console.log("  classify miss", scheme.name, light.name, got);
  }
}
check("synthetic faces classify under varied light", classOk === classTotal, classOk + "/" + classTotal);

// Hard pairs: red vs orange, white vs yellow, including a warm cast.
const hard = {
  U: [236, 232, 214],
  R: [188, 36, 34],
  F: [28, 146, 74],
  D: [232, 196, 48],
  L: [226, 112, 32],
  B: [36, 82, 180]
};
let hardOk = 0;
for (const light of LIGHTS) {
  const faces = [];
  for (let f = 0; f < 6; f++) faces.push(Array(9).fill(hard["URFDLB"[f]]));
  // Put the easy-to-confuse colors on neighboring faces, including centers.
  faces[0][0] = hard.D; // yellow on white face
  faces[3][1] = hard.U; // warm white on yellow face
  faces[1][2] = hard.L; // orange on red face
  faces[4][3] = hard.R; // red on orange face
  const samples = faces.map((face) => Solid.sampleFace(paintFace(face, light), 180));
  const classified = Solid.classifyScan(samples);
  const expect = faces.map((face) => face.map((rgb) => {
    return "URFDLB".split("").find((ch) => hard[ch] === rgb);
  }).join("")).join("");
  if (Solid.facesToString(classified.cells) === expect) hardOk++;
  else console.log("  hard miss", light.name, Solid.facesToString(classified.cells));
}
check("red-orange and white-yellow stay distinct", hardOk === LIGHTS.length, hardOk + "/" + LIGHTS.length);

console.log(failed ? "FAILED " + failed : "ALL PASSED");
process.exit(failed ? 1 : 0);
