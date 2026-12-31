/* Kumamon picture-cube engine. Works in the browser and in Node. */
(function (root) {
  "use strict";

  var FACES = ["U", "R", "F", "D", "L", "B"];
  var NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  var READ_UP = [[0, 0, -1], [0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 1, 0], [0, 1, 0]];
  var READ_RIGHT = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
  /* Solved tile-image up, in the scan/hold frame (READ_UP at the top of each face).
     Face images are stored in that same frame, so a solved sticker has rot 0.
     U logo top points to the big face (back).
     R is stored already turned so the spear top points to the big face (back)
     while the badge side stays at the top of the image.
     F, L, B picture tops point up.
     D flower top points to the red front. */
  var PIC_UP = [[0, 0, -1], [0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 1, 0], [0, 1, 0]];

  var FACE_INFO = [
    { face: "U", art: "F", name: "黑色徽章", short: "徽章", detail: "KUMAMOTO KUMAMON", topHint: "大笑臉那一側", swatch: "#1c1c1c" },
    { face: "R", art: "D", name: "淺藍持矛", short: "持矛", detail: "くまモン", topHint: "徽章那一側", swatch: "#8fd0ea" },
    { face: "F", art: "C", name: "紅色 GO TO", short: "紅臉", detail: "GO TO KUMAMOTO", topHint: "徽章那一側", swatch: "#d23b3b" },
    { face: "D", art: "A", name: "黃色花朵", short: "花朵", detail: "花朵與笑臉", topHint: "紅色 GO TO 那一側", swatch: "#f0c43a" },
    { face: "L", art: "B", name: "綠色揮手", short: "綠臉", detail: "KUMAMOTO PREFECTURE", topHint: "徽章那一側", swatch: "#7dcc6a" },
    { face: "B", art: "E", name: "黑色大笑臉", short: "大笑臉", detail: "Kumamon 大笑臉", topHint: "徽章那一側", swatch: "#1c1c1c" }
  ];

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function key(p) { return Math.round(p[0]) + "," + Math.round(p[1]) + "," + Math.round(p[2]); }
  function rotNeg90(v, axis) {
    var cx = axis[1] * v[2] - axis[2] * v[1];
    var cy = axis[2] * v[0] - axis[0] * v[2];
    var cz = axis[0] * v[1] - axis[1] * v[0];
    var d = dot(axis, v);
    return [-cx + axis[0] * d, -cy + axis[1] * d, -cz + axis[2] * d];
  }
  function rotPos90(v, axis) {
    var cx = axis[1] * v[2] - axis[2] * v[1];
    var cy = axis[2] * v[0] - axis[0] * v[2];
    var cz = axis[0] * v[1] - axis[1] * v[0];
    var d = dot(axis, v);
    return [cx + axis[0] * d, cy + axis[1] * d, cz + axis[2] * d];
  }
  function rotVec(v, axis, dir) { return dir > 0 ? rotNeg90(v, axis) : rotPos90(v, axis); }

  var GEOM = [];
  var POS = {};
  (function buildGeom() {
    for (var f = 0; f < 6; f++) {
      for (var i = 0; i < 9; i++) {
        var r = Math.floor(i / 3), c = i % 3;
        var pos = [
          NORMAL[f][0] + READ_RIGHT[f][0] * (c - 1) + READ_UP[f][0] * (1 - r),
          NORMAL[f][1] + READ_RIGHT[f][1] * (c - 1) + READ_UP[f][1] * (1 - r),
          NORMAL[f][2] + READ_RIGHT[f][2] * (c - 1) + READ_UP[f][2] * (1 - r)
        ];
        var idx = f * 9 + i;
        GEOM[idx] = { pos: pos, n: NORMAL[f].slice(), face: f, row: r, col: c };
        POS[key(pos) + "|" + key(NORMAL[f])] = idx;
      }
    }
  })();

  function solvedState() {
    return GEOM.map(function (g, idx) {
      return { tile: idx, pos: g.pos.slice(), n: g.n.slice(), up: PIC_UP[g.face].slice() };
    });
  }
  function cloneState(st) {
    return st.map(function (s) {
      return { tile: s.tile, pos: s.pos.slice(), n: s.n.slice(), up: s.up.slice() };
    });
  }
  function applyQuarter(st, face, dir) {
    var axis = NORMAL[face];
    for (var i = 0; i < st.length; i++) {
      var s = st[i];
      if (Math.round(dot(s.pos, axis)) === 1) {
        s.pos = rotVec(s.pos, axis, dir);
        s.n = rotVec(s.n, axis, dir);
        s.up = rotVec(s.up, axis, dir);
      }
    }
  }
  function applyMove(st, move) {
    if (!move) return;
    var face = FACES.indexOf(move.charAt(0));
    if (face < 0) throw new Error("bad move " + move);
    var times = 1, dir = 1;
    if (move.charAt(1) === "2") times = 2;
    if (move.charAt(1) === "'") dir = -1;
    for (var t = 0; t < times; t++) applyQuarter(st, face, dir);
  }
  function splitAlg(alg) {
    if (!alg) return [];
    return String(alg).trim().split(/\s+/).filter(Boolean);
  }
  function applyAlg(st, alg) {
    var moves = splitAlg(alg);
    for (var i = 0; i < moves.length; i++) applyMove(st, moves[i]);
  }
  function invertMove(m) {
    if (m.charAt(1) === "2") return m;
    if (m.charAt(1) === "'") return m.charAt(0);
    return m.charAt(0) + "'";
  }
  function invertAlg(alg) {
    return splitAlg(alg).reverse().map(invertMove).join(" ");
  }
  function snapshot(st) {
    var out = new Array(54);
    for (var i = 0; i < st.length; i++) {
      var s = st[i];
      var idx = POS[key(s.pos) + "|" + key(s.n)];
      if (idx == null) throw new Error("lost sticker");
      out[idx] = { tile: s.tile, up: s.up.slice(), n: s.n.slice(), pos: s.pos.slice() };
    }
    return out;
  }
  function colorsOf(st) {
    return snapshot(st).map(function (x) { return FACES[Math.floor(x.tile / 9)]; }).join("");
  }
  function pictureSolved(st) {
    var fs = snapshot(st);
    for (var i = 0; i < 54; i++) {
      if (fs[i].tile !== i) return false;
      if (dot(fs[i].up, PIC_UP[Math.floor(i / 9)]) < 0.5) return false;
    }
    return true;
  }
  function readingRot(up, face) {
    if (dot(up, READ_UP[face]) > 0.5) return 0;
    if (dot(up, READ_RIGHT[face]) > 0.5) return 1;
    if (dot(up, READ_UP[face]) < -0.5) return 2;
    if (dot(up, READ_RIGHT[face]) < -0.5) return 3;
    return 0;
  }
  function centerOri(st) {
    var fs = snapshot(st);
    var ori = [];
    for (var f = 0; f < 6; f++) {
      var up = fs[f * 9 + 4].up;
      var pic = PIC_UP[f];
      if (dot(up, pic) > 0.5) ori.push(0);
      else if (dot(up, pic) < -0.5) ori.push(2);
      else {
        var cx = pic[1] * up[2] - pic[2] * up[1];
        var cy = pic[2] * up[0] - pic[0] * up[2];
        var cz = pic[0] * up[1] - pic[1] * up[0];
        ori.push(dot([cx, cy, cz], NORMAL[f]) > 0 ? 3 : 1);
      }
    }
    return ori;
  }
  function piecesHome(st) {
    var fs = snapshot(st);
    for (var i = 0; i < 54; i++) {
      if (i % 9 === 4) {
        if (Math.floor(fs[i].tile / 9) !== Math.floor(i / 9)) return false;
      } else if (fs[i].tile !== i || dot(fs[i].up, PIC_UP[Math.floor(i / 9)]) < 0.5) {
        return false;
      }
    }
    return true;
  }

  function upFromReadingRot(face, rot) {
    var up = READ_UP[face].slice();
    rot = ((rot % 4) + 4) % 4;
    for (var k = 0; k < rot; k++) up = rotNeg90(up, NORMAL[face]);
    return up;
  }
  function stateFromCells(cells) {
    if (!cells || cells.length !== 54) throw new Error("need 54 cells");
    var st = [];
    for (var i = 0; i < 54; i++) {
      var face = Math.floor(i / 9);
      var g = GEOM[i];
      st.push({
        tile: cells[i].tile,
        pos: g.pos.slice(),
        n: g.n.slice(),
        up: upFromReadingRot(face, cells[i].rot || 0)
      });
    }
    return st;
  }
  function cellsFromState(st) {
    var fs = snapshot(st);
    return fs.map(function (x, i) {
      return { tile: x.tile, rot: readingRot(x.up, Math.floor(i / 9)) };
    });
  }

  function countTiles(cells) {
    var seen = {};
    var faceCount = [0, 0, 0, 0, 0, 0];
    for (var i = 0; i < cells.length; i++) {
      var t = cells[i].tile;
      if (t == null || t < 0 || t > 53) return { ok: false, reason: "有格子還沒選好圖案。" };
      if (seen[t]) return { ok: false, reason: "同一塊圖案出現了兩次，請再檢查一次。" };
      seen[t] = true;
      faceCount[Math.floor(t / 9)]++;
    }
    for (var f = 0; f < 6; f++) {
      if (faceCount[f] !== 9) return { ok: false, reason: "每一面都應該剛好有 9 塊，請再檢查一次。" };
    }
    for (var c = 0; c < 6; c++) {
      var center = cells[c * 9 + 4].tile;
      if (Math.floor(center / 9) !== c) {
        return { ok: false, reason: "中心塊的位置不對。請確認拿法：上面是徽章，前面是紅色 GO TO，左面是綠色揮手。" };
      }
    }
    return { ok: true };
  }

  var U180 = "R U R' U R U R' U R U R' U R U R' U R U R' U";
  var UA = "R U' R U R U R U' R' U' R2";
  var UA3 = (UA + " " + UA + " " + UA);

  function faceOfNormal(n) {
    for (var i = 0; i < 6; i++) if (dot(NORMAL[i], n) > 0.5) return i;
    return -1;
  }
  function allRemaps() {
    var seen = {};
    var out = [];
    var q = [NORMAL.map(function (n) { return n.slice(); })];
    while (q.length) {
      var normals = q.pop();
      var k = normals.map(key).join("|");
      if (seen[k]) continue;
      seen[k] = true;
      out.push(normals.map(faceOfNormal));
      for (var f = 0; f < 3; f++) {
        for (var d = -1; d <= 1; d += 2) {
          q.push(normals.map(function (n) { return rotVec(n, NORMAL[f], d); }));
        }
      }
    }
    return out;
  }
  function remapAlg(alg, remap) {
    return splitAlg(alg).map(function (m) {
      return FACES[remap[FACES.indexOf(m.charAt(0))]] + m.slice(1);
    }).join(" ");
  }

  var generators = null;
  function buildGenerators() {
    if (generators) return generators;
    var remaps = allRemaps();
    var seen = {};
    var gens = [];
    function consider(alg) {
      if (!alg || seen[alg]) return;
      var st = solvedState();
      applyAlg(st, alg);
      if (!piecesHome(st)) return;
      var ori = centerOri(st).join("");
      if (ori === "000000") return;
      seen[alg] = true;
      gens.push({ alg: alg, len: splitAlg(alg).length });
    }
    for (var i = 0; i < remaps.length; i++) {
      consider(remapAlg(U180, remaps[i]));
      var pair = remapAlg(UA3, remaps[i]);
      consider(pair);
      consider(invertAlg(pair));
    }
    generators = gens;
    return gens;
  }

  function stateFromOri(ori) {
    var st = solvedState();
    for (var f = 0; f < 6; f++) {
      var tile = f * 9 + 4;
      for (var i = 0; i < st.length; i++) {
        if (st[i].tile === tile) {
          for (var k = 0; k < ori[f]; k++) st[i].up = rotNeg90(st[i].up, NORMAL[f]);
        }
      }
    }
    return st;
  }

  var transitions = null;
  function oriKeyFromIndex(n) {
    var ori = [];
    for (var f = 5; f >= 0; f--) { ori[f] = n & 3; n >>= 2; }
    return ori;
  }
  function buildTransitions() {
    if (transitions) return transitions;
    var gens = buildGenerators();
    transitions = gens.map(function (g) {
      var map = new Array(4096);
      for (var n = 0; n < 4096; n++) {
        var ori = oriKeyFromIndex(n);
        var st = stateFromOri(ori);
        applyAlg(st, g.alg);
        var nxt = centerOri(st);
        map[n] = ((((nxt[0] << 2) | nxt[1]) << 2 | nxt[2]) << 2 | nxt[3]) << 2 | nxt[4];
        map[n] = (map[n] << 2) | nxt[5];
      }
      return { alg: g.alg, len: g.len, map: map };
    });
    return transitions;
  }
  function keyIndex(ori) {
    return (((((ori[0] << 2) | ori[1]) << 2 | ori[2]) << 2 | ori[3]) << 2 | ori[4]) << 2 | ori[5];
  }
  function indexOri(n) {
    return oriKeyFromIndex(n);
  }

  function solveCenters(ori) {
    var startIdx = keyIndex(ori);
    if (startIdx === 0) return "";
    var gens = buildTransitions();
    var dist = new Array(4096);
    var prev = new Array(4096);
    for (var z = 0; z < 4096; z++) dist[z] = Infinity;
    dist[startIdx] = 0;
    var heap = [{ k: startIdx, d: 0 }];
    function push(item) {
      heap.push(item);
      var i = heap.length - 1;
      while (i > 0) {
        var p = (i - 1) >> 1;
        if (heap[p].d <= heap[i].d) break;
        var tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp;
        i = p;
      }
    }
    function pop() {
      var top = heap[0];
      var last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        var i = 0;
        while (true) {
          var l = i * 2 + 1, r = l + 1, s = i;
          if (l < heap.length && heap[l].d < heap[s].d) s = l;
          if (r < heap.length && heap[r].d < heap[s].d) s = r;
          if (s === i) break;
          var tmp = heap[s]; heap[s] = heap[i]; heap[i] = tmp;
          i = s;
        }
      }
      return top;
    }
    while (heap.length) {
      var cur = pop();
      if (cur.d !== dist[cur.k]) continue;
      if (cur.k === 0) break;
      for (var g = 0; g < gens.length; g++) {
        var nk = gens[g].map[cur.k];
        var nd = cur.d + gens[g].len;
        if (nd < dist[nk]) {
          dist[nk] = nd;
          prev[nk] = { prev: cur.k, alg: gens[g].alg };
          push({ k: nk, d: nd });
        }
      }
    }
    if (!prev[0]) return null;
    var parts = [];
    var k = 0;
    while (k !== startIdx) {
      var step = prev[k];
      if (!step) return null;
      parts.push(step.alg);
      k = step.prev;
    }
    return parts.reverse().join(" ");
  }

  function simplify(alg) {
    var moves = splitAlg(alg);
    var out = [];
    function power(m) {
      if (m.charAt(1) === "2") return 2;
      if (m.charAt(1) === "'") return 3;
      return 1;
    }
    function fromPower(face, p) {
      p = ((p % 4) + 4) % 4;
      if (p === 0) return "";
      if (p === 1) return face;
      if (p === 2) return face + "2";
      return face + "'";
    }
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      if (out.length && out[out.length - 1].charAt(0) === m.charAt(0)) {
        var face = m.charAt(0);
        var p = power(out.pop()) + power(m);
        var merged = fromPower(face, p);
        if (merged) out.push(merged);
      } else out.push(m);
    }
    return out.join(" ");
  }

  var solverReady = false;
  function ensureSolver(Cube) {
    if (!solverReady) {
      Cube.initSolver();
      solverReady = true;
    }
  }

  function validateColors(Cube, colorStr) {
    if (!/^[URFDLB]{54}$/.test(colorStr)) return "圖案資料不完整。";
    var counts = { U: 0, R: 0, F: 0, D: 0, L: 0, B: 0 };
    for (var i = 0; i < 54; i++) counts[colorStr.charAt(i)]++;
    for (var f = 0; f < 6; f++) if (counts[FACES[f]] !== 9) return "每一面都應該剛好有 9 塊，請再檢查一次。";
    var centers = colorStr.charAt(4) + colorStr.charAt(13) + colorStr.charAt(22) + colorStr.charAt(31) + colorStr.charAt(40) + colorStr.charAt(49);
    if (centers !== "URFDLB") return "中心塊的位置不對。請確認拿法：上面是徽章，前面是紅色 GO TO，左面是綠色揮手。";
    var cube = Cube.fromString(colorStr);
    if (cube.asString() !== colorStr) return "這個狀態無法還原，請再檢查每一塊的位置和方向。";
    return "";
  }

  function solveState(st, Cube) {
    ensureSolver(Cube);
    var colorStr = colorsOf(st);
    var err = validateColors(Cube, colorStr);
    if (err) return { ok: false, error: err };
    var cube = Cube.fromString(colorStr);
    var colorSol = "";
    if (!cube.isSolved()) colorSol = cube.solve() || "";
    var work = cloneState(st);
    applyAlg(work, colorSol);
    if (colorsOf(work) !== "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB") {
      return { ok: false, error: "顏色還沒辦法對齊，請再檢查一次掃描結果。" };
    }
    var ori = centerOri(work);
    var centerSol = solveCenters(ori);
    if (centerSol == null) return { ok: false, error: "中心方向無法還原，請再檢查每一塊的方向。" };
    applyAlg(work, centerSol);
    if (!pictureSolved(work)) return { ok: false, error: "算出的步驟沒有把圖案轉回來，請再檢查一次。" };
    var solution = simplify([colorSol, centerSol].filter(Boolean).join(" "));
    var verify = cloneState(st);
    applyAlg(verify, solution);
    if (!pictureSolved(verify)) return { ok: false, error: "步驟驗證失敗，請再試一次。" };
    return { ok: true, solution: solution, moves: splitAlg(solution), colors: colorStr };
  }

  function solveCells(cells, Cube) {
    var basic = countTiles(cells);
    if (!basic.ok) return { ok: false, error: basic.reason };
    try {
      return solveState(stateFromCells(cells), Cube);
    } catch (e) {
      return { ok: false, error: "這個狀態無法還原，請再檢查每一塊的位置和方向。" };
    }
  }

  function scrambleAlg(n, rng) {
    rng = rng || Math.random;
    var suffixes = ["", "2", "'"];
    var seq = [];
    var prev = "";
    for (var i = 0; i < n; i++) {
      var face;
      do { face = FACES[Math.floor(rng() * 6)]; } while (face === prev);
      prev = face;
      seq.push(face + suffixes[Math.floor(rng() * 3)]);
    }
    return seq.join(" ");
  }

  var api = {
    FACES: FACES,
    FACE_INFO: FACE_INFO,
    NORMAL: NORMAL,
    READ_UP: READ_UP,
    READ_RIGHT: READ_RIGHT,
    PIC_UP: PIC_UP,
    GEOM: GEOM,
    solvedState: solvedState,
    cloneState: cloneState,
    applyMove: applyMove,
    applyAlg: applyAlg,
    invertAlg: invertAlg,
    snapshot: snapshot,
    colorsOf: colorsOf,
    pictureSolved: pictureSolved,
    centerOri: centerOri,
    stateFromCells: stateFromCells,
    cellsFromState: cellsFromState,
    readingRot: readingRot,
    countTiles: countTiles,
    solveCells: solveCells,
    solveState: solveState,
    ensureSolver: ensureSolver,
    scrambleAlg: scrambleAlg,
    simplify: simplify,
    splitAlg: splitAlg,
    buildGenerators: buildGenerators
  };

  root.KumaEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
