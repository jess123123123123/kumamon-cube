/* Solid-color 3x3 support. Faces are named by the scanned centers, not by a fixed color scheme. */
(function (root) {
  "use strict";

  var FACES = ["U", "R", "F", "D", "L", "B"];
  var CORNER_FACELETS = [
    [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
    [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]
  ];
  var CORNER_COLORS = [
    ["U", "R", "F"], ["U", "F", "L"], ["U", "L", "B"], ["U", "B", "R"],
    ["D", "F", "R"], ["D", "L", "F"], ["D", "B", "L"], ["D", "R", "B"]
  ];
  var EDGE_FACELETS = [
    [5, 10], [7, 19], [3, 37], [1, 46],
    [32, 16], [28, 25], [30, 43], [34, 52],
    [23, 12], [21, 41], [50, 39], [48, 14]
  ];
  var EDGE_COLORS = [
    ["U", "R"], ["U", "F"], ["U", "L"], ["U", "B"],
    ["D", "R"], ["D", "F"], ["D", "L"], ["D", "B"],
    ["F", "R"], ["F", "L"], ["B", "L"], ["B", "R"]
  ];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var d = max - min;
    var h = 0;
    if (d > 1e-6) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h: h, s: max === 0 ? 0 : d / max, v: max };
  }

  function rgbToLab(r, g, b) {
    function lin(c) {
      c /= 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    var R = lin(r), G = lin(g), B = lin(b);
    var x = (R * 0.4124564 + G * 0.3575761 + B * 0.1804375) / 0.95047;
    var y = (R * 0.2126729 + G * 0.7151522 + B * 0.0721750);
    var z = (R * 0.0193339 + G * 0.1191920 + B * 0.9503041) / 1.08883;
    function f(t) { return t > 0.008856 ? Math.pow(t, 1 / 3) : (7.787 * t) + 16 / 116; }
    var fx = f(x), fy = f(y), fz = f(z);
    return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
  }

  function hueDist(a, b) {
    var d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  }

  function chroma(lab) { return Math.sqrt(lab.a * lab.a + lab.b * lab.b); }

  function isWarm(hsv) {
    return hsv.s > 0.28 && (hsv.h < 48 || hsv.h >= 345);
  }

  function isPale(hsv, lab) {
    return hsv.s < 0.34 || (chroma(lab) < 28 && hsv.v > 0.55);
  }

  function colorDistance(sample, center) {
    var sl = rgbToLab(sample.r, sample.g, sample.b);
    var cl = rgbToLab(center.r, center.g, center.b);
    var sh = rgbToHsv(sample.r, sample.g, sample.b);
    var ch = rgbToHsv(center.r, center.g, center.b);
    var dL = sl.L - cl.L, da = sl.a - cl.a, db = sl.b - cl.b;
    // Brightness changes move L more than hue, so L is down-weighted.
    var dist = Math.sqrt(0.28 * dL * dL + da * da + db * db);
    var sampleChroma = chroma(sl), centerChroma = chroma(cl);
    dist += Math.abs(sampleChroma - centerChroma) * 0.22;

    if (sh.s > 0.22 && ch.s > 0.22) {
      var hd = hueDist(sh.h, ch.h);
      var hueWeight = 0.42;
      // Red and orange sit close in hue, so hue decides between them.
      if (isWarm(sh) && isWarm(ch)) hueWeight = 1.15;
      dist += hd * hueWeight;
    } else if (isWarm(sh) !== isWarm(ch) && (sh.s > 0.35 || ch.s > 0.35)) {
      dist += 18;
    }

    // White vs yellow: chroma and the yellow-blue axis matter more than lightness.
    if (isPale(sh, sl) || isPale(ch, cl) || (sh.h > 38 && sh.h < 78 && ch.h > 38 && ch.h < 78)) {
      dist += Math.abs(sampleChroma - centerChroma) * 0.55;
      dist += Math.abs(sl.b - cl.b) * 0.35;
      if (isPale(sh, sl) && !isPale(ch, cl) && ch.s > 0.4) dist += 16;
      if (!isPale(sh, sl) && isPale(ch, cl) && sh.s > 0.4) dist += 16;
    }
    return dist;
  }

  function medianChannel(values) {
    values.sort(function (a, b) { return a - b; });
    return values[Math.floor(values.length / 2)];
  }

  function sampleFace(data, size) {
    var cells = [];
    var cell = size / 3;
    for (var i = 0; i < 9; i++) {
      var r = Math.floor(i / 3), c = i % 3;
      var inset = cell * 0.28;
      var x0 = Math.round(c * cell + inset);
      var y0 = Math.round(r * cell + inset);
      var x1 = Math.round((c + 1) * cell - inset);
      var y1 = Math.round((r + 1) * cell - inset);
      var rs = [], gs = [], bs = [];
      for (var y = y0; y < y1; y++) {
        for (var x = x0; x < x1; x++) {
          var o = (y * size + x) * 4;
          rs.push(data[o]); gs.push(data[o + 1]); bs.push(data[o + 2]);
        }
      }
      cells.push({ r: medianChannel(rs), g: medianChannel(gs), b: medianChannel(bs) });
    }
    return cells;
  }

  function centersTooClose(centers) {
    var pairs = [];
    for (var i = 0; i < 6; i++) {
      for (var j = i + 1; j < 6; j++) {
        var d = colorDistance(centers[i], centers[j]);
        if (d < 16) pairs.push([i, j, d]);
      }
    }
    return pairs;
  }

  function classifyScan(faceSamples) {
    if (!faceSamples || faceSamples.length !== 6) throw new Error("need 6 faces");
    var centers = [];
    for (var f = 0; f < 6; f++) centers.push(faceSamples[f][4]);
    var close = centersTooClose(centers);
    var cells = [];
    for (var face = 0; face < 6; face++) {
      for (var i = 0; i < 9; i++) {
        var sample = faceSamples[face][i];
        var best = 0, bestD = Infinity, second = Infinity;
        for (var c = 0; c < 6; c++) {
          var d = colorDistance(sample, centers[c]);
          if (d < bestD) { second = bestD; bestD = d; best = c; }
          else if (d < second) second = d;
        }
        var gap = second - bestD;
        var low = gap < 6 || bestD > 28 || close.length > 0;
        if (i === 4) {
          best = face;
          low = close.some(function (pair) { return pair[0] === face || pair[1] === face; });
        }
        cells.push({
          face: best,
          rgb: sample,
          distance: bestD,
          confidence: clamp(gap / (bestD + 8), 0, 1),
          low: low
        });
      }
    }
    return { cells: cells, centers: centers, closeCenters: close };
  }

  function colorName(rgb) {
    var hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    var lab = rgbToLab(rgb.r, rgb.g, rgb.b);
    if (hsv.v < 0.22) return "深色";
    if (isPale(hsv, lab) && hsv.v > 0.62) return "白色";
    if (hsv.h < 16 || hsv.h >= 345) return "紅色";
    if (hsv.h < 42) return "橙色";
    if (hsv.h < 75) return "黃色";
    if (hsv.h < 165) return "綠色";
    if (hsv.h < 255) return "藍色";
    if (hsv.h < 320) return "紫色";
    return "紅色";
  }

  function cssColor(rgb) {
    return "rgb(" + Math.round(rgb.r) + "," + Math.round(rgb.g) + "," + Math.round(rgb.b) + ")";
  }

  function solvedColors() {
    return "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
  }

  function facesToString(cells) {
    return cells.map(function (cell) { return FACES[cell.face]; }).join("");
  }

  function countColors(colorStr) {
    var counts = { U: 0, R: 0, F: 0, D: 0, L: 0, B: 0 };
    for (var i = 0; i < colorStr.length; i++) {
      var ch = colorStr.charAt(i);
      if (counts[ch] == null) return null;
      counts[ch]++;
    }
    return counts;
  }

  function cornerIndex(colors) {
    var key = colors.slice().sort().join("");
    for (var i = 0; i < CORNER_COLORS.length; i++) {
      if (CORNER_COLORS[i].slice().sort().join("") === key) return i;
    }
    return -1;
  }

  function edgeIndex(colors) {
    var a = colors[0], b = colors[1];
    for (var i = 0; i < EDGE_COLORS.length; i++) {
      if ((EDGE_COLORS[i][0] === a && EDGE_COLORS[i][1] === b) || (EDGE_COLORS[i][0] === b && EDGE_COLORS[i][1] === a)) return i;
    }
    return -1;
  }

  function cornerTwist(facelets, colors) {
    for (var ori = 0; ori < 3; ori++) {
      var c = facelets[ori];
      if (colors[c] === "U" || colors[c] === "D") return ori;
    }
    return -1;
  }

  function permutationParity(perm) {
    var seen = [];
    var swaps = 0;
    for (var i = 0; i < perm.length; i++) seen[i] = false;
    for (var s = 0; s < perm.length; s++) {
      if (seen[s]) continue;
      var len = 0;
      var j = s;
      while (!seen[j]) {
        seen[j] = true;
        j = perm[j];
        len++;
      }
      swaps += len - 1;
    }
    return swaps % 2;
  }

  function validateSolid(colorStr) {
    if (!/^[URFDLB]{54}$/.test(colorStr || "")) return "顏色資料不完整，請把 54 格都填好。";
    var counts = countColors(colorStr);
    for (var f = 0; f < 6; f++) {
      if (counts[FACES[f]] !== 9) return "每一種顏色都要剛好 9 格。請再檢查展開圖。";
    }
    var centers = colorStr.charAt(4) + colorStr.charAt(13) + colorStr.charAt(22) + colorStr.charAt(31) + colorStr.charAt(40) + colorStr.charAt(49);
    if (centers !== "URFDLB") return "中心顏色和掃描時的面不一致。請確認六面的中心都不同，而且沒有改錯。";

    var colors = colorStr.split("");
    var cornerPerm = [];
    var twist = 0;
    var seenCorner = {};
    for (var i = 0; i < 8; i++) {
      var trip = CORNER_FACELETS[i].map(function (idx) { return colors[idx]; });
      var ci = cornerIndex(trip);
      if (ci < 0) return "有一個角的三種顏色不可能在同一塊上。請再檢查那個角。";
      if (seenCorner[ci]) return "有一塊角出現了兩次。請再檢查展開圖。";
      seenCorner[ci] = true;
      cornerPerm[i] = ci;
      var tw = cornerTwist(CORNER_FACELETS[i], colors);
      if (tw < 0) return "有一個角沒有上面或下面的顏色，這樣轉不回來。請再檢查。";
      twist += tw;
    }
    if (twist % 3 !== 0) return "角塊扭轉了，這個狀態轉不回來。請再檢查角的顏色。";

    var edgePerm = [];
    var flip = 0;
    var seenEdge = {};
    for (var e = 0; e < 12; e++) {
      var pair = [colors[EDGE_FACELETS[e][0]], colors[EDGE_FACELETS[e][1]]];
      var ei = edgeIndex(pair);
      if (ei < 0) return "有一個邊的兩種顏色不可能在同一塊上。請再檢查那個邊。";
      if (seenEdge[ei]) return "有一塊邊出現了兩次。請再檢查展開圖。";
      seenEdge[ei] = true;
      edgePerm[e] = ei;
      var oriented = pair[0] === EDGE_COLORS[ei][0] && pair[1] === EDGE_COLORS[ei][1];
      // Edge orientation is defined against the U/D or F/B sticker, matching cubejs.
      var flipBit = 0;
      if (pair[0] === "U" || pair[0] === "D") flipBit = 0;
      else if (pair[1] === "U" || pair[1] === "D") flipBit = 1;
      else if (pair[0] === "F" || pair[0] === "B") flipBit = 0;
      else flipBit = 1;
      flip += flipBit;
      if (!oriented && flipBit === 0 && (pair[0] === EDGE_COLORS[ei][1])) {
        // keep flipBit from the rule above; orientation check is only for debugging
      }
    }
    if (flip % 2 !== 0) return "邊塊翻面了，這個狀態轉不回來。請再檢查邊的顏色。";
    if (permutationParity(cornerPerm) !== permutationParity(edgePerm)) {
      return "塊的排列不對，這個狀態轉不回來。請再檢查有沒有看錯顏色。";
    }
    return "";
  }

  // After a clockwise quarter turn, facelet i holds the sticker that was at SRC[face][i].
  var MOVE_SRC = {
    U: [6, 3, 0, 7, 4, 1, 8, 5, 2, 45, 46, 47, 12, 13, 14, 15, 16, 17, 9, 10, 11, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 18, 19, 20, 39, 40, 41, 42, 43, 44, 36, 37, 38, 48, 49, 50, 51, 52, 53],
    R: [0, 1, 20, 3, 4, 23, 6, 7, 26, 15, 12, 9, 16, 13, 10, 17, 14, 11, 18, 19, 29, 21, 22, 32, 24, 25, 35, 27, 28, 51, 30, 31, 48, 33, 34, 45, 36, 37, 38, 39, 40, 41, 42, 43, 44, 8, 46, 47, 5, 49, 50, 2, 52, 53],
    F: [0, 1, 2, 3, 4, 5, 44, 41, 38, 6, 10, 11, 7, 13, 14, 8, 16, 17, 24, 21, 18, 25, 22, 19, 26, 23, 20, 15, 12, 9, 30, 31, 32, 33, 34, 35, 36, 37, 27, 39, 40, 28, 42, 43, 29, 45, 46, 47, 48, 49, 50, 51, 52, 53],
    D: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 24, 25, 26, 18, 19, 20, 21, 22, 23, 42, 43, 44, 33, 30, 27, 34, 31, 28, 35, 32, 29, 36, 37, 38, 39, 40, 41, 51, 52, 53, 45, 46, 47, 48, 49, 50, 15, 16, 17],
    L: [53, 1, 2, 50, 4, 5, 47, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 0, 19, 20, 3, 22, 23, 6, 25, 26, 18, 28, 29, 21, 31, 32, 24, 34, 35, 42, 39, 36, 43, 40, 37, 44, 41, 38, 45, 46, 33, 48, 49, 30, 51, 52, 27],
    B: [11, 14, 17, 3, 4, 5, 6, 7, 8, 9, 10, 35, 12, 13, 34, 15, 16, 33, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 36, 39, 42, 2, 37, 38, 1, 40, 41, 0, 43, 44, 51, 48, 45, 52, 49, 46, 53, 50, 47]
  };

  function applyColorMove(colorStr, move) {
    var face = move.charAt(0);
    var times = move.charAt(1) === "2" ? 2 : move.charAt(1) === "'" ? 3 : 1;
    var src = MOVE_SRC[face];
    var arr = colorStr.split("");
    for (var t = 0; t < times; t++) {
      var next = new Array(54);
      for (var i = 0; i < 54; i++) next[i] = arr[src[i]];
      arr = next;
    }
    return arr.join("");
  }

  function applyColorAlg(colorStr, alg) {
    var moves = String(alg || "").trim() ? String(alg).trim().split(/\s+/) : [];
    for (var i = 0; i < moves.length; i++) colorStr = applyColorMove(colorStr, moves[i]);
    return colorStr;
  }

  function solveSolid(colorStr, Cube) {
    var err = validateSolid(colorStr);
    if (err) return { ok: false, error: err };
    if (!Cube) return { ok: false, error: "解題程式還沒準備好。" };
    if (Cube.initSolver && !Cube._solidReady) {
      Cube.initSolver();
      Cube._solidReady = true;
    }
    var cube;
    try { cube = Cube.fromString(colorStr); }
    catch (e) { return { ok: false, error: "這個顏色狀態無法還原，請再檢查一次。" }; }
    if (cube.asString() !== colorStr) return { ok: false, error: "這個顏色狀態無法還原，請再檢查每一格。" };
    var solution = "";
    if (colorStr !== solvedColors()) {
      solution = cube.solve(25) || "";
      if (!solution) return { ok: false, error: "這次沒有算出步驟，請再檢查顏色後重試。" };
    }
    var verify = applyColorAlg(colorStr, solution);
    var cubeVerify = Cube.fromString(colorStr);
    if (solution) cubeVerify.move(solution);
    if (verify !== solvedColors() || !cubeVerify.isSolved()) {
      return { ok: false, error: "算出的步驟沒有把方塊轉回來，請再檢查顏色。" };
    }
    var moves = solution ? solution.trim().split(/\s+/).filter(Boolean) : [];
    return { ok: true, solution: moves.join(" "), moves: moves, colors: colorStr };
  }

  var api = {
    FACES: FACES,
    rgbToHsv: rgbToHsv,
    rgbToLab: rgbToLab,
    colorDistance: colorDistance,
    sampleFace: sampleFace,
    classifyScan: classifyScan,
    colorName: colorName,
    cssColor: cssColor,
    solvedColors: solvedColors,
    facesToString: facesToString,
    validateSolid: validateSolid,
    applyColorMove: applyColorMove,
    applyColorAlg: applyColorAlg,
    solveSolid: solveSolid
  };

  root.SolidEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
