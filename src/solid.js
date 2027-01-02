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
    // Sample the inner sticker only. Borders, glare, and neighboring seams stay out.
    var inset = cell * 0.32;
    for (var i = 0; i < 9; i++) {
      var r = Math.floor(i / 3), c = i % 3;
      var x0 = Math.round(c * cell + inset);
      var y0 = Math.round(r * cell + inset);
      var x1 = Math.round((c + 1) * cell - inset);
      var y1 = Math.round((r + 1) * cell - inset);
      var rs = [], gs = [], bs = [], lums = [];
      for (var y = y0; y < y1; y++) {
        for (var x = x0; x < x1; x++) {
          var o = (y * size + x) * 4;
          rs.push(data[o]); gs.push(data[o + 1]); bs.push(data[o + 2]);
          lums.push(0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]);
        }
      }
      var mid = medianChannel(lums.slice());
      var keepR = [], keepG = [], keepB = [];
      for (var p = 0; p < lums.length; p++) {
        if (lums[p] + 28 < mid && lums[p] < mid * 0.62) continue;
        keepR.push(rs[p]); keepG.push(gs[p]); keepB.push(bs[p]);
      }
      if (keepR.length < 8) {
        keepR = rs; keepG = gs; keepB = bs;
      }
      cells.push({ r: medianChannel(keepR), g: medianChannel(keepG), b: medianChannel(keepB) });
    }
    return cells;
  }

  function rotateSamples(samples, k) {
    k = ((k % 4) + 4) % 4;
    var cur = samples.map(function (cell) { return { r: cell.r, g: cell.g, b: cell.b }; });
    for (var t = 0; t < k; t++) {
      var next = new Array(9);
      for (var r = 0; r < 3; r++) {
        for (var c = 0; c < 3; c++) next[r * 3 + c] = cur[(2 - c) * 3 + r];
      }
      cur = next;
    }
    return cur;
  }

  function normalizeFaceLighting(face) {
    // Correct uneven light from the black plastic seams. Do not flatten sticker
    // colors toward the face average, or white and yellow turn gray.
    var w = face.width, h = face.height;
    var src = face.data;
    var lum = new Float32Array(w * h);
    var i, p;
    var dark = [];
    for (i = 0, p = 0; i < lum.length; i++, p += 4) {
      lum[i] = 0.2126 * src[p] + 0.7152 * src[p + 1] + 0.0722 * src[p + 2];
      if (lum[i] < 58) dark.push(lum[i]);
    }
    var out = new Uint8ClampedArray(src.length);
    if (dark.length < w * h * 0.04) {
      out.set(src);
      return { width: w, height: h, data: out };
    }
    dark.sort(function (a, b) { return a - b; });
    var target = Math.max(16, dark[Math.floor(dark.length / 2)]);
    var radius = Math.max(8, Math.round(Math.min(w, h) / 6));
    var seam = new Float32Array(w * h);
    var weight = new Float32Array(w * h);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (lum[y * w + x] >= 58) continue;
        var x0 = Math.max(0, x - radius), x1 = Math.min(w - 1, x + radius);
        var y0 = Math.max(0, y - radius), y1 = Math.min(h - 1, y + radius);
        for (var yy = y0; yy <= y1; yy++) {
          for (var xx = x0; xx <= x1; xx++) {
            var idx = yy * w + xx;
            seam[idx] += lum[y * w + x];
            weight[idx] += 1;
          }
        }
      }
    }
    for (i = 0, p = 0; i < lum.length; i++, p += 4) {
      var local = weight[i] > 0 ? seam[i] / weight[i] : target;
      var scale = clamp(target / Math.max(12, local), 0.78, 1.32);
      out[p] = clamp(Math.round(src[p] * scale), 0, 255);
      out[p + 1] = clamp(Math.round(src[p + 1] * scale), 0, 255);
      out[p + 2] = clamp(Math.round(src[p + 2] * scale), 0, 255);
      out[p + 3] = 255;
    }
    return { width: w, height: h, data: out };
  }

  function balanceSolidSamples(faceSamples) {
    var mr = 0, mg = 0, mb = 0;
    for (var f = 0; f < 6; f++) {
      mr += faceSamples[f][4].r;
      mg += faceSamples[f][4].g;
      mb += faceSamples[f][4].b;
    }
    mr /= 6; mg /= 6; mb /= 6;
    var gray = (mr + mg + mb) / 3;
    var kr = clamp(gray / Math.max(mr, 1), 0.88, 1.14);
    var kg = clamp(gray / Math.max(mg, 1), 0.88, 1.14);
    var kb = clamp(gray / Math.max(mb, 1), 0.88, 1.14);
    return faceSamples.map(function (face) {
      return face.map(function (cell) {
        return {
          r: clamp(Math.round(cell.r * kr), 0, 255),
          g: clamp(Math.round(cell.g * kg), 0, 255),
          b: clamp(Math.round(cell.b * kb), 0, 255)
        };
      });
    });
  }

  function orientSolidScan(faceSamples) {
    if (!faceSamples || faceSamples.length !== 6) throw new Error("need 6 faces");
    var balanced = faceSamples;
    var best = null;
    var rots = [0, 0, 0, 0, 0, 0];
    function rotCost(list) {
      var sum = 0;
      for (var i = 0; i < 6; i++) sum += Math.min(list[i], 4 - list[i]);
      return sum;
    }
    function consider() {
      var oriented = [];
      for (var f = 0; f < 6; f++) oriented.push(rotateSamples(balanced[f], rots[f]));
      var classified = classifyScan(oriented);
      var colors = facesToString(classified.cells);
      var error = validateSolid(colors);
      var conf = 0;
      for (var i = 0; i < classified.cells.length; i++) conf += classified.cells[i].confidence;
      var score = (error ? 0 : 100000) + conf * 20 - rotCost(rots);
      if (!best || score > best.score) {
        best = {
          score: score,
          rots: rots.slice(),
          samples: oriented,
          classified: classified,
          colors: colors,
          error: error,
          ok: !error
        };
      }
    }
    function search(idx) {
      if (idx === 6) {
        consider();
        return;
      }
      for (var k = 0; k < 4; k++) {
        rots[idx] = k;
        search(idx + 1);
      }
    }
    search(0);
    return best;
  }

  function downscaleImage(image, longSide) {
    var scale = longSide / Math.max(image.width, image.height);
    if (scale > 1) scale = 1;
    var w = Math.max(1, Math.round(image.width * scale));
    var h = Math.max(1, Math.round(image.height * scale));
    var out = new Uint8ClampedArray(w * h * 4);
    for (var y = 0; y < h; y++) {
      var y0 = Math.floor(y * image.height / h);
      var y1 = Math.max(y0 + 1, Math.floor((y + 1) * image.height / h));
      if (y1 > image.height) y1 = image.height;
      for (var x = 0; x < w; x++) {
        var x0 = Math.floor(x * image.width / w);
        var x1 = Math.max(x0 + 1, Math.floor((x + 1) * image.width / w));
        if (x1 > image.width) x1 = image.width;
        var rs = 0, gs = 0, bs = 0, n = 0;
        for (var yy = y0; yy < y1; yy++) {
          for (var xx = x0; xx < x1; xx++) {
            var p = (yy * image.width + xx) * 4;
            rs += image.data[p]; gs += image.data[p + 1]; bs += image.data[p + 2];
            n++;
          }
        }
        var o = (y * w + x) * 4;
        out[o] = rs / n; out[o + 1] = gs / n; out[o + 2] = bs / n; out[o + 3] = 255;
      }
    }
    return { width: w, height: h, data: out, scale: scale };
  }

  function medianByte(values) {
    values.sort(function (a, b) { return a - b; });
    return values[Math.floor(values.length / 2)] || 0;
  }

  function orderQuad(pts) {
    var cx = 0, cy = 0, i;
    for (i = 0; i < 4; i++) { cx += pts[i].x; cy += pts[i].y; }
    cx /= 4; cy /= 4;
    var ordered = pts.slice().sort(function (a, b) {
      return Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx);
    });
    var start = 0, best = Infinity;
    for (i = 0; i < 4; i++) {
      var s = ordered[i].x + ordered[i].y;
      if (s < best) { best = s; start = i; }
    }
    ordered = ordered.slice(start).concat(ordered.slice(0, start));
    var area = 0;
    for (i = 0; i < 4; i++) {
      var a = ordered[i], b = ordered[(i + 1) % 4];
      area += a.x * b.y - b.x * a.y;
    }
    if (area < 0) ordered = [ordered[0], ordered[3], ordered[2], ordered[1]];
    return ordered;
  }

  function hullQuad(image) {
    var W = image.width, H = image.height, data = image.data;
    var rs = [], gs = [], bs = [];
    var x, y, o;
    for (x = 0; x < W; x += 2) {
      for (y = 0; y < 3; y++) {
        o = (y * W + x) * 4; rs.push(data[o]); gs.push(data[o + 1]); bs.push(data[o + 2]);
        o = ((H - 1 - y) * W + x) * 4; rs.push(data[o]); gs.push(data[o + 1]); bs.push(data[o + 2]);
      }
    }
    for (y = 0; y < H; y += 2) {
      for (x = 0; x < 3; x++) {
        o = (y * W + x) * 4; rs.push(data[o]); gs.push(data[o + 1]); bs.push(data[o + 2]);
        o = (y * W + (W - 1 - x)) * 4; rs.push(data[o]); gs.push(data[o + 1]); bs.push(data[o + 2]);
      }
    }
    var bg = [medianByte(rs), medianByte(gs), medianByte(bs)];
    var mask = new Uint8Array(W * H);
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        o = (y * W + x) * 4;
        var dr = data[o] - bg[0], dg = data[o + 1] - bg[1], db = data[o + 2] - bg[2];
        mask[y * W + x] = Math.sqrt(dr * dr + dg * dg + db * db) > 34 ? 1 : 0;
      }
    }
    var rad = Math.max(2, Math.round(Math.min(W, H) * 0.016));
    var grown = new Uint8Array(W * H);
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        if (!mask[y * W + x]) continue;
        for (var dy = -rad; dy <= rad; dy++) {
          var ny = y + dy;
          if (ny < 0 || ny >= H) continue;
          for (var dx = -rad; dx <= rad; dx++) {
            var nx = x + dx;
            if (nx < 0 || nx >= W) continue;
            grown[ny * W + nx] = 1;
          }
        }
      }
    }
    var seen = new Uint8Array(W * H);
    var best = null;
    var qx = new Int32Array(W * H), qy = new Int32Array(W * H);
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        var start = y * W + x;
        if (!grown[start] || seen[start]) continue;
        var qh = 0, qt = 0;
        qx[qt] = x; qy[qt] = y; qt++; seen[start] = 1;
        var count = 0;
        var pts = [];
        while (qh < qt) {
          var cx = qx[qh], cy = qy[qh];
          qh++; count++;
          if (((cx + cy) & 1) === 0) pts.push([cx, cy]);
          var nbs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (var n = 0; n < 4; n++) {
            var mx = cx + nbs[n][0], my = cy + nbs[n][1];
            if (mx < 0 || my < 0 || mx >= W || my >= H) continue;
            var mi = my * W + mx;
            if (!grown[mi] || seen[mi]) continue;
            seen[mi] = 1;
            qx[qt] = mx; qy[qt] = my; qt++;
          }
        }
        if (!best || count > best.count) best = { count: count, pts: pts };
      }
    }
    if (!best || best.count < W * H * 0.035 || best.pts.length < 12) return null;
    var hullPts = best.pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    var lower = [];
    for (var li = 0; li < hullPts.length; li++) {
      var lp = hullPts[li];
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], lp) <= 0) lower.pop();
      lower.push(lp);
    }
    var upper = [];
    for (var ui = hullPts.length - 1; ui >= 0; ui--) {
      var up = hullPts[ui];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], up) <= 0) upper.pop();
      upper.push(up);
    }
    var hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    if (hull.length < 4) return null;
    var bestRect = null;
    for (var hi = 0; hi < hull.length; hi++) {
      var a = hull[hi], b = hull[(hi + 1) % hull.length];
      var edx = b[0] - a[0], edy = b[1] - a[1];
      var len = Math.sqrt(edx * edx + edy * edy) || 1;
      edx /= len; edy /= len;
      var nx = -edy, ny = edx;
      var minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (var hp = 0; hp < hull.length; hp++) {
        var u = hull[hp][0] * edx + hull[hp][1] * edy;
        var v = hull[hp][0] * nx + hull[hp][1] * ny;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      var rectArea = (maxU - minU) * (maxV - minV);
      if (!bestRect || rectArea < bestRect.area) {
        bestRect = { area: rectArea, dx: edx, dy: edy, nx: nx, ny: ny, minU: minU, maxU: maxU, minV: minV, maxV: maxV };
      }
    }
    function corner(u, v) {
      return { x: u * bestRect.dx + v * bestRect.nx, y: u * bestRect.dy + v * bestRect.ny };
    }
    var raw = [
      corner(bestRect.minU, bestRect.minV),
      corner(bestRect.maxU, bestRect.minV),
      corner(bestRect.maxU, bestRect.maxV),
      corner(bestRect.minU, bestRect.maxV)
    ];
    var ordered = orderQuad(raw);
    var qx0 = (ordered[0].x + ordered[1].x + ordered[2].x + ordered[3].x) / 4;
    var qy0 = (ordered[0].y + ordered[1].y + ordered[2].y + ordered[3].y) / 4;
    return ordered.map(function (pt) {
      var vx = pt.x - qx0, vy = pt.y - qy0;
      var vl = Math.sqrt(vx * vx + vy * vy) || 1;
      return { x: pt.x - vx / vl * rad * 0.65, y: pt.y - vy / vl * rad * 0.65 };
    });
  }

  function solveLinear8(A, b) {
    var n = b.length;
    var M = A.map(function (row, i) { return row.concat([b[i]]); });
    for (var col = 0; col < n; col++) {
      var piv = col;
      for (var r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      var tmp = M[col]; M[col] = M[piv]; M[piv] = tmp;
      var div = M[col][col] || 1e-9;
      for (var c = col; c <= n; c++) M[col][c] /= div;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === col) continue;
        var f = M[r2][col];
        for (var c2 = col; c2 <= n; c2++) M[r2][c2] -= f * M[col][c2];
      }
    }
    return M.map(function (row) { return row[n]; });
  }

  function homography(from, to) {
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var x = from[i].x, y = from[i].y, u = to[i].x, v = to[i].y;
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    var h = solveLinear8(A, b);
    h.push(1);
    return h;
  }

  function warpFace(image, corners, size) {
    size = size || 180;
    var out = new Uint8ClampedArray(size * size * 4);
    var H = homography(
      [{ x: 0, y: 0 }, { x: size - 1, y: 0 }, { x: size - 1, y: size - 1 }, { x: 0, y: size - 1 }],
      corners
    );
    var w = image.width, h = image.height, data = image.data;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var ww = H[6] * x + H[7] * y + H[8];
        var u = (H[0] * x + H[1] * y + H[2]) / ww;
        var v = (H[3] * x + H[4] * y + H[5]) / ww;
        var o = (y * size + x) * 4;
        if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) {
          out[o] = 30; out[o + 1] = 30; out[o + 2] = 30; out[o + 3] = 255;
          continue;
        }
        var x0 = Math.floor(u), y0 = Math.floor(v);
        var dx = u - x0, dy = v - y0;
        for (var c = 0; c < 3; c++) {
          var p00 = data[(y0 * w + x0) * 4 + c];
          var p10 = data[(y0 * w + x0 + 1) * 4 + c];
          var p01 = data[((y0 + 1) * w + x0) * 4 + c];
          var p11 = data[((y0 + 1) * w + x0 + 1) * 4 + c];
          out[o + c] = p00 * (1 - dx) * (1 - dy) + p10 * dx * (1 - dy) + p01 * (1 - dx) * dy + p11 * dx * dy;
        }
        out[o + 3] = 255;
      }
    }
    return { width: size, height: size, data: out };
  }

  function gridContrast(face) {
    var s = face.width, data = face.data;
    function lumAt(x, y) {
      var o = (y * s + x) * 4;
      return 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    }
    var cell = s / 3;
    var seam = 0, sn = 0, inner = 0, inn = 0;
    for (var i = 1; i < 3; i++) {
      var line = Math.round(i * cell);
      for (var t = Math.round(s * 0.12); t < s * 0.88; t++) {
        seam += lumAt(line, t) + lumAt(t, line);
        sn += 2;
      }
    }
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        var x0 = Math.round(c * cell + cell * 0.32);
        var x1 = Math.round((c + 1) * cell - cell * 0.32);
        var y0 = Math.round(r * cell + cell * 0.32);
        var y1 = Math.round((r + 1) * cell - cell * 0.32);
        for (var y = y0; y < y1; y += 2) {
          for (var x = x0; x < x1; x += 2) {
            inner += lumAt(x, y);
            inn++;
          }
        }
      }
    }
    return (inner / Math.max(inn, 1)) - (seam / Math.max(sn, 1));
  }

  function quadArea(corners) {
    var area = 0;
    for (var i = 0; i < 4; i++) {
      var a = corners[i], b = corners[(i + 1) % 4];
      area += a.x * b.y - b.x * a.y;
    }
    return Math.abs(area) / 2;
  }

  function detectSolidQuad(image) {
    if (!image || !image.width || !image.height || !image.data) return { ok: false, corners: null, score: 0 };
    var small = downscaleImage(image, 360);
    var candidates = [];
    var hull = hullQuad(small);
    if (hull) candidates.push(hull);
    var inset = Math.min(small.width, small.height) * 0.08;
    candidates.push([
      { x: inset, y: inset },
      { x: small.width - 1 - inset, y: inset },
      { x: small.width - 1 - inset, y: small.height - 1 - inset },
      { x: inset, y: small.height - 1 - inset }
    ]);
    var best = null;
    for (var i = 0; i < candidates.length; i++) {
      var corners = orderQuad(candidates[i]);
      var frac = quadArea(corners) / (small.width * small.height);
      if (frac < 0.06 || frac > 0.98) continue;
      var warped = warpFace(small, corners, 150);
      var contrast = gridContrast(warped);
      var score = contrast + frac * 8;
      if (!best || score > best.score) best = { corners: corners, score: score, contrast: contrast, areaFrac: frac };
    }
    if (!best) return { ok: false, corners: null, score: 0 };
    var full = best.corners.map(function (p) {
      return {
        x: clamp(p.x / small.scale, 0, image.width - 1),
        y: clamp(p.y / small.scale, 0, image.height - 1)
      };
    });
    var ok = best.contrast > 16 && best.areaFrac > 0.08 && best.areaFrac < 0.96;
    return { ok: ok, corners: full, score: best.score, contrast: best.contrast, areaFrac: best.areaFrac };
  }

  function defaultQuad(width, height) {
    var side = Math.min(width, height) * 0.72;
    var x = (width - side) / 2, y = (height - side) / 2;
    return [
      { x: x, y: y },
      { x: x + side, y: y },
      { x: x + side, y: y + side },
      { x: x, y: y + side }
    ];
  }

  function readSolidPhoto(image) {
    var det = detectSolidQuad(image);
    var corners = det.ok && det.corners ? det.corners : defaultQuad(image.width, image.height);
    var warped = warpFace(image, corners, 180);
    var lit = normalizeFaceLighting(warped);
    return {
      ok: det.ok,
      corners: corners,
      warped: warped,
      samples: sampleFace(lit.data, 180),
      score: det.score
    };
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
    rotateSamples: rotateSamples,
    normalizeFaceLighting: normalizeFaceLighting,
    balanceSolidSamples: balanceSolidSamples,
    orientSolidScan: orientSolidScan,
    detectSolidQuad: detectSolidQuad,
    warpFace: warpFace,
    readSolidPhoto: readSolidPhoto,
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
