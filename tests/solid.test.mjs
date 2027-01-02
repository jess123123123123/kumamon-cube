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

function rotateFaceColors(face, k) {
  let cur = face.slice();
  for (let t = 0; t < k; t++) {
    const next = new Array(9);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) next[r * 3 + c] = cur[(2 - c) * 3 + r];
    }
    cur = next;
  }
  return cur;
}

let orientOk = 0;
const orientRots = [1, 2, 3, 1, 2, 3];
for (const scheme of SCHEMES) {
  const packed = scrambleFaces(scheme);
  for (const light of LIGHTS) {
    const rotated = packed.faces.map((face, i) => rotateFaceColors(face, orientRots[i]));
    const samples = rotated.map((face) => Solid.sampleFace(paintFace(face, light), 180));
    const oriented = Solid.orientSolidScan(samples);
    const solved = oriented.ok ? Solid.solveSolid(oriented.colors, Cube) : { ok: false };
    if (oriented.ok && solved.ok) {
      const replay = Solid.applyColorAlg(oriented.colors, solved.solution);
      if (replay === Solid.solvedColors()) orientOk++;
      else console.log("  orient replay miss", scheme.name, light.name);
    } else {
      console.log("  orient miss", scheme.name, light.name, oriented.error || solved.error);
    }
  }
}
check("rotated solid faces infer orientation and solve", orientOk === SCHEMES.length * LIGHTS.length, orientOk + "/" + (SCHEMES.length * LIGHTS.length));

function clampByte2(v) { return Math.max(0, Math.min(255, Math.round(v))); }

function makeSolidPhoto(faceColors, opt) {
  const W = opt.W || 640;
  const H = opt.H || 800;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const n = ((x * 3 + y * 5) % 17) - 8;
      data[o] = clampByte2(opt.bg[0] + n);
      data[o + 1] = clampByte2(opt.bg[1] + n);
      data[o + 2] = clampByte2(opt.bg[2] + n);
      data[o + 3] = 255;
    }
  }
  const size = opt.size || 360;
  const cx = opt.cx ?? W / 2;
  const cy = opt.cy ?? H / 2;
  const ang = ((opt.rotDeg || 0) * Math.PI) / 180;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const half = size / 2;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({
    x: cx + sx * half * ca - sy * half * sa,
    y: cy + sx * half * sa + sy * half * ca
  }));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const lx = dx * ca + dy * sa;
      const ly = -dx * sa + dy * ca;
      const persp = 1 + (opt.persp || 0) * (ly / half);
      const u = lx / persp;
      const v = ly;
      if (u < -half || u >= half || v < -half || v >= half) continue;
      const fx = ((u + half) / size) * 3;
      const fy = ((v + half) / size) * 3;
      const c = Math.min(2, Math.floor(fx));
      const r = Math.min(2, Math.floor(fy));
      const lx2 = fx - c;
      const ly2 = fy - r;
      const edge = lx2 < 0.06 || ly2 < 0.06 || lx2 > 0.94 || ly2 > 0.94 || u < -half + 5 || v < -half + 5 || u > half - 6 || v > half - 6;
      const rgb = edge ? [22, 22, 22] : faceColors[r * 3 + c];
      const shade = (opt.gain || 1) * (1 + (opt.shade || 0) * (x / W - 0.5));
      const o = (y * W + x) * 4;
      data[o] = clampByte2(rgb[0] * shade * (opt.wb ? opt.wb[0] : 1) + (opt.lift || 0));
      data[o + 1] = clampByte2(rgb[1] * shade * (opt.wb ? opt.wb[1] : 1) + (opt.lift || 0));
      data[o + 2] = clampByte2(rgb[2] * shade * (opt.wb ? opt.wb[2] : 1) + (opt.lift || 0));
      data[o + 3] = 255;
    }
  }
  return { width: W, height: H, data, corners };
}

function cornerError(got, expect) {
  let sum = 0;
  for (let i = 0; i < 4; i++) sum += Math.hypot(got[i].x - expect[i].x, got[i].y - expect[i].y);
  return sum / 4;
}

const photoScheme = SCHEMES[0];
const photoPack = scrambleFaces(photoScheme);
const photoRots = [12, -8, 18, 6, -14, 9];
const photoSamples = [];
let photoDetect = 0;
let photoCorner = 0;
for (let f = 0; f < 6; f++) {
  const photo = makeSolidPhoto(photoPack.faces[f], {
    bg: [78, 118, 86],
    rotDeg: photoRots[f],
    persp: 0.05,
    shade: 0.34,
    gain: 0.92,
    wb: [1.08, 1.0, 0.9],
    size: 350,
    cx: 318,
    cy: 408
  });
  const det = Solid.detectSolidQuad(photo);
  if (det.ok) photoDetect++;
  if (det.ok && cornerError(det.corners, photo.corners) < 28) photoCorner++;
  else console.log("  photo corner miss", f, det.ok, det.corners ? cornerError(det.corners, photo.corners).toFixed(1) : "none", det.contrast);
  const read = Solid.readSolidPhoto(photo);
  photoSamples.push(read.samples);
}
check("auto corner detection on synthetic solid photos", photoDetect === 6 && photoCorner === 6, photoDetect + " detected, " + photoCorner + " corners");

const turnedPhoto = makeSolidPhoto(rotateFaceColors(photoPack.faces[0], 1), {
  bg: [78, 118, 86],
  rotDeg: 90,
  persp: 0.04,
  shade: 0.2,
  size: 340
});
const turnedRead = Solid.readSolidPhoto(turnedPhoto);
const turnedSamples = photoSamples.slice();
turnedSamples[0] = turnedRead.samples;
const turnedOriented = Solid.orientSolidScan(turnedSamples);
check(
  "photo rotated by a quarter turn is reoriented",
  turnedRead.ok && turnedOriented.ok && turnedOriented.colors === photoPack.str,
  (turnedOriented && turnedOriented.colors) || "no orientation"
);

const photoOriented = Solid.orientSolidScan(photoSamples);
const photoColors = photoOriented.ok ? photoOriented.colors : "";
const photoSolved = photoOriented.ok ? Solid.solveSolid(photoOriented.colors, Cube) : { ok: false, error: photoOriented.error };
check(
  "synthetic solid photos classify and solve",
  photoOriented.ok && photoColors === photoPack.str && photoSolved.ok && Solid.applyColorAlg(photoColors, photoSolved.solution) === Solid.solvedColors(),
  (photoOriented.error || photoSolved.error || "") + " got " + photoColors + " expect " + photoPack.str
);

console.log(failed ? "FAILED " + failed : "ALL PASSED");
process.exit(failed ? 1 : 0);
