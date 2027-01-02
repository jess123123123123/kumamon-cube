/* Picture-cube recognizer ported from the frozen CP1+CP5 pipeline.
   Works in the browser and in Node. */
(function (root) {
  "use strict";

  var ART = "FDCABE";
  var ART_INDEX = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5 };
  var POS = ["左上", "上", "右上", "左", "中", "右", "左下", "下", "右下"];
  var FACES = ["U", "R", "F", "D", "L", "B"];
  var NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  var READ_UP = [[0, 0, -1], [0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 1, 0], [0, 1, 0]];
  var READ_RIGHT = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
  var ENG_TO_ART = [];
  var ART_TO_ENG = [];
  (function () {
    for (var t = 0; t < 54; t++) {
      ENG_TO_ART[t] = ART_INDEX[ART.charAt(Math.floor(t / 9))] * 9 + (t % 9);
    }
    for (var e = 0; e < 54; e++) ART_TO_ENG[ENG_TO_ART[e]] = e;
  })();

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function rgbImage(image) {
    if (!image || !image.width || !image.height || !image.data) throw new Error("bad image");
    var w = image.width, h = image.height, src = image.data;
    if (image.channels === 3 || src.length === w * h * 3) {
      return { width: w, height: h, data: src, channels: 3 };
    }
    var out = new Uint8Array(w * h * 3);
    for (var i = 0, p = 0; i < w * h; i++, p += 4) {
      var o = i * 3;
      out[o] = src[p]; out[o + 1] = src[p + 1]; out[o + 2] = src[p + 2];
    }
    return { width: w, height: h, data: out, channels: 3 };
  }

  function lanczosKernel(x) {
    if (x === 0) return 1;
    var ax = Math.abs(x);
    if (ax >= 3) return 0;
    var pix = Math.PI * x;
    return (Math.sin(pix) / pix) * (Math.sin(pix / 3) / (pix / 3));
  }

  var lanczosCache = {};
  function lanczosTables(inSize, outSize) {
    var key = inSize + "x" + outSize;
    if (lanczosCache[key]) return lanczosCache[key];
    var built = buildLanczosTables(inSize, outSize);
    lanczosCache[key] = built;
    return built;
  }
  function buildLanczosTables(inSize, outSize) {
    var scale = inSize / outSize;
    var filterScale = Math.max(scale, 1);
    var support = 3 * filterScale;
    var starts = new Int32Array(outSize);
    var counts = new Int32Array(outSize);
    var weightBuf = [];
    var maxCount = 0;
    for (var x = 0; x < outSize; x++) {
      var center = (x + 0.5) * scale;
      var left = Math.max(0, Math.floor(center - support));
      var right = Math.min(inSize, Math.ceil(center + support));
      var wsum = 0;
      var ws = [];
      for (var ix = left; ix < right; ix++) {
        var wgt = lanczosKernel((ix + 0.5 - center) / filterScale);
        ws.push(wgt);
        wsum += wgt;
      }
      if (wsum === 0) wsum = 1;
      starts[x] = left;
      counts[x] = ws.length;
      if (ws.length > maxCount) maxCount = ws.length;
      for (var k = 0; k < ws.length; k++) ws[k] /= wsum;
      weightBuf.push(ws);
    }
    var weights = new Float32Array(outSize * maxCount);
    for (var x2 = 0; x2 < outSize; x2++) {
      for (var k2 = 0; k2 < weightBuf[x2].length; k2++) weights[x2 * maxCount + k2] = weightBuf[x2][k2];
    }
    return { starts: starts, counts: counts, weights: weights, maxCount: maxCount };
  }

  function resizeLanczos(img, outW, outH) {
    var inW = img.width, inH = img.height, src = img.data;
    if (outW === inW && outH === inH) return { width: outW, height: outH, data: src, channels: 3 };
    var tx = lanczosTables(inW, outW);
    var tmp = new Float32Array(outW * inH * 3);
    for (var y = 0; y < inH; y++) {
      var row = y * inW;
      for (var x = 0; x < outW; x++) {
        var left = tx.starts[x], count = tx.counts[x], base = x * tx.maxCount;
        var r = 0, g = 0, b = 0;
        for (var k = 0; k < count; k++) {
          var p = (row + left + k) * 3;
          var ww = tx.weights[base + k];
          r += src[p] * ww; g += src[p + 1] * ww; b += src[p + 2] * ww;
        }
        var o = (y * outW + x) * 3;
        tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b;
      }
    }
    var ty = lanczosTables(inH, outH);
    var out = new Uint8Array(outW * outH * 3);
    for (var oy = 0; oy < outH; oy++) {
      var top = ty.starts[oy], countY = ty.counts[oy], baseY = oy * ty.maxCount;
      for (var ox = 0; ox < outW; ox++) {
        var rr = 0, gg = 0, bb = 0;
        for (var t = 0; t < countY; t++) {
          var q = ((top + t) * outW + ox) * 3;
          var wt = ty.weights[baseY + t];
          rr += tmp[q] * wt; gg += tmp[q + 1] * wt; bb += tmp[q + 2] * wt;
        }
        var d = (oy * outW + ox) * 3;
        out[d] = rr < 0 ? 0 : rr > 255 ? 255 : (rr + 0.5) | 0;
        out[d + 1] = gg < 0 ? 0 : gg > 255 ? 255 : (gg + 0.5) | 0;
        out[d + 2] = bb < 0 ? 0 : bb > 255 ? 255 : (bb + 0.5) | 0;
      }
    }
    return { width: outW, height: outH, data: out, channels: 3 };
  }

  function triangle(x) {
    x = Math.abs(x);
    return x < 1 ? 1 - x : 0;
  }

  function resizeBilinearRGB(img, outW, outH) {
    // Pillow BILINEAR: triangle filter with support scaled when downsampling.
    var inW = img.width, inH = img.height, src = img.data;
    var scaleX = inW / outW, scaleY = inH / outH;
    var filterX = Math.max(scaleX, 1), filterY = Math.max(scaleY, 1);
    var supportX = filterX, supportY = filterY;
    var tmp = new Float32Array(outW * inH * 3);
    for (var x = 0; x < outW; x++) {
      var center = (x + 0.5) * scaleX;
      var left = Math.max(0, Math.floor(center - supportX));
      var right = Math.min(inW, Math.ceil(center + supportX));
      var weights = [];
      var wsum = 0;
      for (var ix = left; ix < right; ix++) {
        var wgt = triangle((ix + 0.5 - center) / filterX);
        weights.push(wgt);
        wsum += wgt;
      }
      if (wsum === 0) wsum = 1;
      for (var y = 0; y < inH; y++) {
        var r = 0, g = 0, b = 0;
        for (var k = 0; k < weights.length; k++) {
          var p = (y * inW + left + k) * 3;
          r += src[p] * weights[k]; g += src[p + 1] * weights[k]; b += src[p + 2] * weights[k];
        }
        var o = (y * outW + x) * 3;
        tmp[o] = r / wsum; tmp[o + 1] = g / wsum; tmp[o + 2] = b / wsum;
      }
    }
    var out = new Uint8Array(outW * outH * 3);
    for (var oy = 0; oy < outH; oy++) {
      var cy = (oy + 0.5) * scaleY;
      var top = Math.max(0, Math.floor(cy - supportY));
      var bot = Math.min(inH, Math.ceil(cy + supportY));
      var yw = [];
      var ysum = 0;
      for (var iy = top; iy < bot; iy++) {
        var wy = triangle((iy + 0.5 - cy) / filterY);
        yw.push(wy); ysum += wy;
      }
      if (ysum === 0) ysum = 1;
      for (var ox = 0; ox < outW; ox++) {
        var rr = 0, gg = 0, bb = 0;
        for (var t = 0; t < yw.length; t++) {
          var q = ((top + t) * outW + ox) * 3;
          rr += tmp[q] * yw[t]; gg += tmp[q + 1] * yw[t]; bb += tmp[q + 2] * yw[t];
        }
        var d = (oy * outW + ox) * 3;
        out[d] = clamp(Math.round(rr / ysum), 0, 255);
        out[d + 1] = clamp(Math.round(gg / ysum), 0, 255);
        out[d + 2] = clamp(Math.round(bb / ysum), 0, 255);
      }
    }
    return { width: outW, height: outH, data: out, channels: 3 };
  }

  function gaussianBlurRGB(img, sigma) {
    var radius = Math.max(1, Math.ceil(sigma * 3));
    var kernel = new Float32Array(radius * 2 + 1);
    var sum = 0;
    for (var i = -radius; i <= radius; i++) {
      var v = Math.exp(-(i * i) / (2 * sigma * sigma));
      kernel[i + radius] = v; sum += v;
    }
    for (var k = 0; k < kernel.length; k++) kernel[k] /= sum;
    var w = img.width, h = img.height, src = img.data;
    var tmp = new Float32Array(w * h * 3);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var r = 0, g = 0, b = 0;
        for (var t = -radius; t <= radius; t++) {
          var xx = x + t;
          if (xx < 0) xx = 0; else if (xx >= w) xx = w - 1;
          var p = (y * w + xx) * 3;
          var wt = kernel[t + radius];
          r += src[p] * wt; g += src[p + 1] * wt; b += src[p + 2] * wt;
        }
        var o = (y * w + x) * 3;
        tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b;
      }
    }
    var out = new Float32Array(w * h * 3);
    for (var y2 = 0; y2 < h; y2++) {
      for (var x2 = 0; x2 < w; x2++) {
        var r2 = 0, g2 = 0, b2 = 0;
        for (var t2 = -radius; t2 <= radius; t2++) {
          var yy = y2 + t2;
          if (yy < 0) yy = 0; else if (yy >= h) yy = h - 1;
          var p2 = (yy * w + x2) * 3;
          var wt2 = kernel[t2 + radius];
          r2 += tmp[p2] * wt2; g2 += tmp[p2 + 1] * wt2; b2 += tmp[p2 + 2] * wt2;
        }
        var o2 = (y2 * w + x2) * 3;
        out[o2] = r2; out[o2 + 1] = g2; out[o2 + 2] = b2;
      }
    }
    return out;
  }

  function percentile97(values) {
    var n = values.length;
    if (!n) return 1;
    var idx = 0.97 * (n - 1);
    var lo = Math.floor(idx), hi = Math.ceil(idx);
    var a = nthElement(values, lo);
    if (lo === hi) return a;
    var b = nthElement(values, hi);
    return a * (hi - idx) + b * (idx - lo);
  }

  function nthElement(values, k) {
    var arr = values instanceof Float32Array ? values.slice() : Float32Array.from(values);
    var left = 0, right = arr.length - 1;
    while (left < right) {
      var pivot = arr[(left + right) >> 1];
      var i = left, j = right;
      while (i <= j) {
        while (arr[i] < pivot) i++;
        while (arr[j] > pivot) j--;
        if (i <= j) {
          var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
          i++; j--;
        }
      }
      if (k <= j) right = j;
      else if (k >= i) left = i;
      else return arr[k];
    }
    return arr[k];
  }

  function gradients(img) {
    var blurred = gaussianBlurRGB(img, 0.8);
    var w = img.width, h = img.height;
    var dx = new Float32Array(w * h);
    var dy = new Float32Array(w * h);
    for (var y = 0; y < h; y++) {
      for (var x = 1; x < w - 1; x++) {
        var p1 = (y * w + x + 1) * 3, p0 = (y * w + x - 1) * 3;
        var dr = blurred[p1] - blurred[p0];
        var dg = blurred[p1 + 1] - blurred[p0 + 1];
        var db = blurred[p1 + 2] - blurred[p0 + 2];
        dx[y * w + x] = Math.sqrt((dr * dr + dg * dg + db * db) / 3);
      }
    }
    for (var y2 = 1; y2 < h - 1; y2++) {
      for (var x2 = 0; x2 < w; x2++) {
        var q1 = ((y2 + 1) * w + x2) * 3, q0 = ((y2 - 1) * w + x2) * 3;
        var er = blurred[q1] - blurred[q0];
        var eg = blurred[q1 + 1] - blurred[q0 + 1];
        var eb = blurred[q1 + 2] - blurred[q0 + 2];
        dy[y2 * w + x2] = Math.sqrt((er * er + eg * eg + eb * eb) / 3);
      }
    }
    var sx = Math.max(percentile97(dx), 1);
    var sy = Math.max(percentile97(dy), 1);
    for (var i = 0; i < dx.length; i++) {
      dx[i] = clamp(dx[i] / sx, 0, 2);
      dy[i] = clamp(dy[i] / sy, 0, 2);
    }
    return { dx: dx, dy: dy, width: w, height: h };
  }

  function affineFor(w, h, angle) {
    var pad = Math.floor(Math.max(w, h) * 0.12);
    var ow = w + 2 * pad, oh = h + 2 * pad;
    var t = angle * Math.PI / 180;
    var c = Math.cos(t), s = Math.sin(t);
    var offx = w / 2 - (c * ow / 2 - s * oh / 2);
    var offy = h / 2 - (s * ow / 2 + c * oh / 2);
    return { ow: ow, oh: oh, c: c, s: s, offx: offx, offy: offy, pad: pad };
  }

  function transformGray(src, sw, sh, aff) {
    var ow = aff.ow, oh = aff.oh;
    var out = new Float32Array(ow * oh);
    var c = aff.c, s = aff.s, offx = aff.offx, offy = aff.offy;
    var maxX = sw - 1, maxY = sh - 1;
    for (var y = 0; y < oh; y++) {
      var row = y * ow;
      var ix = -s * y + offx;
      var iy = c * y + offy;
      for (var x = 0; x < ow; x++) {
        if (ix >= 0 && iy >= 0 && ix < maxX && iy < maxY) {
          var x0 = ix | 0, y0 = iy | 0;
          var fx = ix - x0, fy = iy - y0;
          var p = y0 * sw + x0;
          var v00 = src[p], v10 = src[p + 1];
          var v01 = src[p + sw], v11 = src[p + sw + 1];
          out[row + x] = v00 + (v10 - v00) * fx + (v01 - v00) * fy + (v00 - v10 - v01 + v11) * fx * fy;
        }
        ix += c;
        iy += s;
      }
    }
    return { data: out, width: ow, height: oh };
  }

  function dilate(g, w, h, axis, r) {
    var out = new Float32Array(w * h);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var best = 0;
        for (var k = -r; k <= r; k++) {
          var xx = x, yy = y;
          if (axis === 1) xx = clamp(x + k, 0, w - 1);
          else yy = clamp(y + k, 0, h - 1);
          var weight = 1 - 0.35 * Math.abs(k) / Math.max(r, 1);
          var v = g[yy * w + xx] * weight;
          if (v > best) best = v;
        }
        out[y * w + x] = best;
      }
    }
    return out;
  }

  function projectionScore(x, y, w, h) {
    var px = new Float64Array(w);
    var py = new Float64Array(h);
    for (var yy = 0; yy < h; yy++) {
      for (var xx = 0; xx < w; xx++) {
        px[xx] += x[yy * w + xx];
        py[yy] += y[yy * w + xx];
      }
    }
    var score = 0;
    for (var i = 0; i < w; i++) score += px[i] * px[i];
    for (var j = 0; j < h; j++) score += py[j] * py[j];
    return score;
  }

  function estimateAngle(dx, dy, w, h) {
    var best = null;
    function consider(angle) {
      var aff = affineFor(w, h, angle);
      var x = transformGray(dx, w, h, aff);
      var y = transformGray(dy, w, h, aff);
      var score = projectionScore(x.data, y.data, x.width, x.height);
      if (!best || score > best.score) best = { score: score, angle: angle };
    }
    for (var a = -10; a <= 10.0001; a += 1) consider(a);
    var base = best.angle;
    for (var b = base - 0.75; b <= base + 0.75001; b += 0.25) {
      if (Math.abs(b - base) < 1e-6) continue;
      consider(b);
    }
    return best.angle;
  }

  function searchGrid(x, y, w, h) {
    var detail = new Float64Array(w * h);
    var total = 0;
    for (var i = 0; i < detail.length; i++) {
      detail[i] = clamp(x[i] + y[i] - 0.65, 0, 2);
      total += detail[i];
    }
    total = Math.max(total, 1);
    var integ = new Float64Array((h + 1) * (w + 1));
    for (var yy = 1; yy <= h; yy++) {
      var row = 0;
      for (var xx = 1; xx <= w; xx++) {
        row += detail[(yy - 1) * w + (xx - 1)];
        integ[yy * (w + 1) + xx] = integ[(yy - 1) * (w + 1) + xx] + row;
      }
    }
    var cx = new Float64Array((h + 1) * w);
    for (var x0 = 0; x0 < w; x0++) {
      var col = 0;
      for (var y0 = 1; y0 <= h; y0++) {
        col += x[(y0 - 1) * w + x0] - 0.18;
        cx[y0 * w + x0] = col;
      }
    }
    var cy = new Float64Array(h * (w + 1));
    for (var y1 = 0; y1 < h; y1++) {
      var run = 0;
      for (var x1 = 1; x1 <= w; x1++) {
        run += y[y1 * w + (x1 - 1)] - 0.18;
        cy[y1 * (w + 1) + x1] = run;
      }
    }
    var best = null;
    var L0 = Math.max(36, Math.floor(w * 0.22));
    var L1 = Math.min(w, h) - 1;
    for (var L = L0; L < L1; L += 4) {
      var kk = [0, Math.round(L / 3), Math.round(2 * L / 3), L];
      for (var ys = 0; ys < h - L; ys += 2) {
        for (var xs = 0; xs < w - L; xs += 2) {
          var vg = 0, hg = 0;
          for (var t = 0; t < 4; t++) {
            var vx = xs + kk[t];
            vg += cx[(ys + L) * w + vx] - cx[ys * w + vx];
            var hy = ys + kk[t];
            hg += cy[hy * (w + 1) + (xs + L)] - cy[hy * (w + 1) + xs];
          }
          vg /= 4; hg /= 4;
          var score = (vg + hg) / (2 * L);
          var inside = integ[(ys + L) * (w + 1) + (xs + L)] - integ[ys * (w + 1) + (xs + L)] - integ[(ys + L) * (w + 1) + xs] + integ[ys * (w + 1) + xs];
          score += 1.6 * (inside / total);
          if (!best || score > best.score) best = { score: score, x: xs, y: ys, L: L };
        }
      }
    }
    return best;
  }

  function localSearch(x, y, w, h, init) {
    var X0 = init.x, Y0 = init.y, LW = init.L, LH = init.L;
    var cx = new Float64Array((h + 1) * w);
    for (var x0 = 0; x0 < w; x0++) {
      var col = 0;
      for (var y0 = 1; y0 <= h; y0++) {
        col += x[(y0 - 1) * w + x0] - 0.18;
        cx[y0 * w + x0] = col;
      }
    }
    var cy = new Float64Array(h * (w + 1));
    for (var y1 = 0; y1 < h; y1++) {
      var run = 0;
      for (var x1 = 1; x1 <= w; x1++) {
        run += y[y1 * w + (x1 - 1)] - 0.18;
        cy[y1 * (w + 1) + x1] = run;
      }
    }
    function lineX(xx, yStart, lh) {
      xx = clamp(xx, 0, w - 1);
      var a = clamp(yStart, 0, h - 1);
      var b = clamp(yStart + lh, a + 1, h);
      return (cx[b * w + xx] - cx[a * w + xx]) / (b - a);
    }
    function lineY(yy, xStart, lw) {
      yy = clamp(yy, 0, h - 1);
      var a = clamp(xStart, 0, w - 1);
      var b = clamp(xStart + lw, a + 1, w);
      return (cy[yy * (w + 1) + b] - cy[yy * (w + 1) + a]) / (b - a);
    }
    for (var iter = 0; iter < 3; iter++) {
      var best = -1e9, nx = X0, nlw = LW;
      for (var lw = LW - 5; lw <= LW + 5; lw++) {
        for (var st = X0 - 5; st <= X0 + 5; st++) {
          if (st < 0 || st + lw >= w || lw <= 0) continue;
          var vals = [];
          for (var j = 0; j < 4; j++) vals.push(lineX(Math.round(st + lw * j / 3), Y0, LH));
          var mean = (vals[0] + vals[1] + vals[2] + vals[3]) / 4;
          var mn = Math.min(vals[0], vals[1], vals[2], vals[3]);
          var sc = mean + 0.5 * mn;
          if (sc > best) { best = sc; nx = st; nlw = lw; }
        }
      }
      X0 = nx; LW = nlw;
      best = -1e9;
      var ny = Y0, nlh = LH;
      for (var lh = LH - 5; lh <= LH + 5; lh++) {
        for (var st2 = Y0 - 5; st2 <= Y0 + 5; st2++) {
          if (st2 < 0 || st2 + lh >= h || lh <= 0) continue;
          var vals2 = [];
          for (var j2 = 0; j2 < 4; j2++) vals2.push(lineY(Math.round(st2 + lh * j2 / 3), X0, LW));
          var mean2 = (vals2[0] + vals2[1] + vals2[2] + vals2[3]) / 4;
          var mn2 = Math.min(vals2[0], vals2[1], vals2[2], vals2[3]);
          var sc2 = mean2 + 0.5 * mn2;
          if (sc2 > best) { best = sc2; ny = st2; nlh = lh; }
        }
      }
      Y0 = ny; LH = nlh;
    }
    return { x: X0, y: Y0, lw: LW, lh: LH };
  }

  function sampleGray(g, w, h, x, y) {
    var xx = clamp(Math.round(x), 0, w - 1);
    var yy = clamp(Math.round(y), 0, h - 1);
    return g[yy * w + xx];
  }

  function fitLine(g, w, h, base, mid, lo, hi, axis) {
    var best = null;
    var ts = new Float64Array(160);
    var span = hi - lo;
    for (var ti = 0; ti < 160; ti++) ts[ti] = lo + 0.05 * span + (ti / 159) * (0.9 * span);
    for (var oi = 0; oi <= 24; oi++) {
      var offset = -6 + oi * 0.5;
      for (var si = 0; si <= 40; si++) {
        var slope = -0.08 + si * 0.004;
        var sum = 0;
        for (var t = 0; t < 160; t++) {
          var pos = base + offset + slope * (ts[t] - mid);
          var xx, yy;
          if (axis === 0) { xx = Math.round(pos); yy = Math.round(ts[t]); }
          else { xx = Math.round(ts[t]); yy = Math.round(pos); }
          if (xx < 0) xx = 0; else if (xx >= w) xx = w - 1;
          if (yy < 0) yy = 0; else if (yy >= h) yy = h - 1;
          sum += g[yy * w + xx];
        }
        var score = sum / 160 - 0.012 * Math.abs(offset);
        if (!best || score > best.score) best = { score: score, base: base + offset, slope: slope };
      }
    }
    return best;
  }

  function boxDownscale(img, maxSide) {
    var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    if (scale >= 1) return { image: img, scale: 1 };
    var outW = Math.max(1, Math.round(img.width * scale));
    var outH = Math.max(1, Math.round(img.height * scale));
    var out = new Uint8Array(outW * outH * 3);
    for (var y = 0; y < outH; y++) {
      var y0 = Math.floor(y * img.height / outH);
      var y1 = Math.max(y0 + 1, Math.floor((y + 1) * img.height / outH));
      for (var x = 0; x < outW; x++) {
        var x0 = Math.floor(x * img.width / outW);
        var x1 = Math.max(x0 + 1, Math.floor((x + 1) * img.width / outW));
        var r = 0, g = 0, b = 0, n = 0;
        for (var yy = y0; yy < y1; yy++) {
          for (var xx = x0; xx < x1; xx++) {
            var p = (yy * img.width + xx) * 3;
            r += img.data[p]; g += img.data[p + 1]; b += img.data[p + 2]; n++;
          }
        }
        var o = (y * outW + x) * 3;
        out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n); out[o + 2] = Math.round(b / n);
      }
    }
    return { image: { width: outW, height: outH, data: out, channels: 3 }, scale: scale, outW: outW, outH: outH };
  }

  function detect(image) {
    var full = rgbImage(image);
    var reduced = boxDownscale(full, 1600);
    var img = reduced.image;
    var W0 = full.width, H0 = full.height;
    var scaleBackX = full.width / img.width;
    var scaleBackY = full.height / img.height;
    var cw = 240;
    var small = resizeLanczos(img, cw, Math.round(img.height * cw / img.width));
    var g = gradients(small);
    var angle = estimateAngle(g.dx, g.dy, small.width, small.height);
    var aff = affineFor(small.width, small.height, angle);
    var x = dilate(transformGray(g.dx, small.width, small.height, aff).data, aff.ow, aff.oh, 1, 1);
    var y = dilate(transformGray(g.dy, small.width, small.height, aff).data, aff.ow, aff.oh, 0, 1);
    var init = searchGrid(x, y, aff.ow, aff.oh);
    if (!init) return { ok: false, corners: null };
    var grid = localSearch(x, y, aff.ow, aff.oh, init);

    var hw = 600;
    var high = resizeLanczos(img, hw, Math.round(img.height * hw / img.width));
    var haff = affineFor(high.width, high.height, angle);
    var hg = gradients(high);
    var hx = dilate(transformGray(hg.dx, high.width, high.height, haff).data, haff.ow, haff.oh, 1, 1);
    var hy = dilate(transformGray(hg.dy, high.width, high.height, haff).data, haff.ow, haff.oh, 0, 1);

    var scaleX = high.width / small.width;
    var scaleY = high.height / small.height;
    function mapPoint(px, py) {
      var ix = aff.c * px - aff.s * py + aff.offx;
      var iy = aff.s * px + aff.c * py + aff.offy;
      ix *= scaleX; iy *= scaleY;
      var dx = ix - haff.offx, dy = iy - haff.offy;
      return {
        x: haff.c * dx + haff.s * dy,
        y: -haff.s * dx + haff.c * dy
      };
    }
    var p0 = mapPoint(grid.x, grid.y);
    var p1 = mapPoint(grid.x + grid.lw, grid.y + grid.lh);
    var X = p0.x, Y = p0.y, LW = p1.x - p0.x, LH = p1.y - p0.y;
    var left = fitLine(hx, haff.ow, haff.oh, X, Y + LH / 2, Y, Y + LH, 0);
    var right = fitLine(hx, haff.ow, haff.oh, X + LW, Y + LH / 2, Y, Y + LH, 0);
    var top = fitLine(hy, haff.ow, haff.oh, Y, X + LW / 2, X, X + LW, 1);
    var bottom = fitLine(hy, haff.ow, haff.oh, Y + LH, X + LW / 2, X, X + LW, 1);
    var my = Y + LH / 2, mx = X + LW / 2;
    var corners = [];
    var pairs = [[left, top], [right, top], [right, bottom], [left, bottom]];
    for (var i = 0; i < 4; i++) {
      var a = pairs[i][0].base, b = pairs[i][0].slope;
      var c = pairs[i][1].base, d = pairs[i][1].slope;
      var C1 = a - b * my, C2 = c - d * mx;
      var xx = (C1 + b * C2) / (1 - b * d);
      var yy = C2 + d * xx;
      var ix = haff.c * xx - haff.s * yy + haff.offx;
      var iy = haff.s * xx + haff.c * yy + haff.offy;
      corners.push([ix * scaleBackX * img.width / high.width, iy * scaleBackY * img.height / high.height]);
    }
    return { ok: true, corners: corners, angle: angle, coarse_score: init.score };
  }

  function cubic(x) {
    var a = -0.5;
    var ax = Math.abs(x);
    if (ax <= 1) return (a + 2) * ax * ax * ax - (a + 3) * ax * ax + 1;
    if (ax < 2) return a * ax * ax * ax - 5 * a * ax * ax + 8 * a * ax - 4 * a;
    return 0;
  }

  function sampleBicubic(img, x, y) {
    var w = img.width, h = img.height, src = img.data;
    var x0 = Math.floor(x), y0 = Math.floor(y);
    var out = [0, 0, 0];
    var wsum = 0;
    for (var j = -1; j <= 2; j++) {
      var yy = clamp(y0 + j, 0, h - 1);
      var wy = cubic(y - (y0 + j));
      for (var i = -1; i <= 2; i++) {
        var xx = clamp(x0 + i, 0, w - 1);
        var wx = cubic(x - (x0 + i));
        var wt = wx * wy;
        var p = (yy * w + xx) * 3;
        out[0] += src[p] * wt; out[1] += src[p + 1] * wt; out[2] += src[p + 2] * wt;
        wsum += wt;
      }
    }
    if (Math.abs(wsum) < 1e-6) wsum = 1;
    return [
      clamp(Math.round(out[0] / wsum), 0, 255),
      clamp(Math.round(out[1] / wsum), 0, 255),
      clamp(Math.round(out[2] / wsum), 0, 255)
    ];
  }

  function solve8(A, b) {
    var n = 8;
    var M = [];
    for (var i = 0; i < n; i++) M.push(A[i].concat([b[i]]));
    for (var col = 0; col < n; col++) {
      var piv = col;
      for (var r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      var tmp = M[col]; M[col] = M[piv]; M[piv] = tmp;
      var div = M[col][col] || 1e-12;
      for (var c = col; c <= n; c++) M[col][c] /= div;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === col) continue;
        var f = M[r2][col];
        for (var c2 = col; c2 <= n; c2++) M[r2][c2] -= f * M[col][c2];
      }
    }
    return M.map(function (row) { return row[n]; });
  }

  function warp(image, corners, size) {
    size = size || 600;
    var img = rgbImage(image);
    var dst = [[0, 0], [size, 0], [size, size], [0, size]];
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var x = dst[i][0], y = dst[i][1], u = corners[i][0], v = corners[i][1];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    var coef = solve8(A, b);
    var out = new Uint8Array(size * size * 3);
    for (var yy = 0; yy < size; yy++) {
      for (var xx = 0; xx < size; xx++) {
        var den = coef[6] * xx + coef[7] * yy + 1;
        var u = (coef[0] * xx + coef[1] * yy + coef[2]) / den;
        var v = (coef[3] * xx + coef[4] * yy + coef[5]) / den;
        var rgb = sampleBicubic(img, u, v);
        var o = (yy * size + xx) * 3;
        out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2];
      }
    }
    return { width: size, height: size, data: out, channels: 3 };
  }

  function warpPhoto(image, corners) {
    var img = rgbImage(image);
    var reduced = boxDownscale(img, 1600);
    var small = reduced.image;
    var scaled = corners.map(function (p) {
      return [p[0] * small.width / img.width, p[1] * small.height / img.height];
    });
    return warp(small, scaled, 600);
  }

  function detectAndWarp(image) {
    var img = rgbImage(image);
    var det = detect(img);
    if (!det.ok) return { ok: false, corners: null, warped: null };
    return { ok: true, corners: det.corners, warped: warpPhoto(img, det.corners), angle: det.angle };
  }

  var SRGB = new Float32Array(256);
  (function () {
    for (var i = 0; i < 256; i++) {
      var c = i / 255;
      SRGB[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
  })();

  function srgbToLinear(c) {
    return SRGB[c];
  }

  function rgbToLabPixel(r, g, b) {
    var R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
    var x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
    var y = (0.2126729 * R + 0.7151522 * G + 0.0721750 * B);
    var z = (0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883;
    function f(t) { return t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116; }
    var fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }

  function cropCell(img, index, frac, size) {
    var w = img.width, h = img.height;
    var r = Math.floor(index / 3), c = index % 3;
    var x0 = Math.floor(c * w / 3), y0 = Math.floor(r * h / 3);
    var x1 = Math.floor((c + 1) * w / 3), y1 = Math.floor((r + 1) * h / 3);
    var cw = x1 - x0, ch = y1 - y0;
    var dx = Math.floor(cw * frac), dy = Math.floor(ch * frac);
    var crop = {
      width: cw - 2 * dx,
      height: ch - 2 * dy,
      data: new Uint8Array((cw - 2 * dx) * (ch - 2 * dy) * 3),
      channels: 3
    };
    for (var y = 0; y < crop.height; y++) {
      for (var x = 0; x < crop.width; x++) {
        var sp = ((y0 + dy + y) * w + (x0 + dx + x)) * 3;
        var dp = (y * crop.width + x) * 3;
        crop.data[dp] = img.data[sp];
        crop.data[dp + 1] = img.data[sp + 1];
        crop.data[dp + 2] = img.data[sp + 2];
      }
    }
    return resizeLanczos(crop, size, size);
  }

  function rotateCW(img, turns) {
    turns = ((turns % 4) + 4) % 4;
    if (!turns) return img;
    var w = img.width, h = img.height;
    var out = new Uint8Array(w * h * 3);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var sx, sy;
        if (turns === 1) { sx = y; sy = w - 1 - x; }
        else if (turns === 2) { sx = w - 1 - x; sy = h - 1 - y; }
        else { sx = h - 1 - y; sy = x; }
        var sp = (sy * w + sx) * 3, dp = (y * w + x) * 3;
        out[dp] = img.data[sp]; out[dp + 1] = img.data[sp + 1]; out[dp + 2] = img.data[sp + 2];
      }
    }
    return { width: w, height: h, data: out, channels: 3 };
  }

  function ncc(a, b) {
    var n = a.length, ma = 0, mb = 0;
    for (var i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    var num = 0, da = 0, db = 0;
    for (var j = 0; j < n; j++) {
      var xa = a[j] - ma, xb = b[j] - mb;
      num += xa * xb; da += xa * xa; db += xb * xb;
    }
    var den = Math.sqrt(da * db);
    return den < 1e-6 ? 0 : num / den;
  }

  function features(img) {
    var w = img.width, h = img.height;
    var lab = new Float32Array(w * h * 3);
    var sum = [0, 0, 0];
    for (var i = 0; i < w * h; i++) {
      var p = i * 3;
      var L = rgbToLabPixel(img.data[p], img.data[p + 1], img.data[p + 2]);
      lab[p] = L[0]; lab[p + 1] = L[1]; lab[p + 2] = L[2];
      sum[0] += L[0]; sum[1] += L[1]; sum[2] += L[2];
    }
    var n = w * h;
    var mean = [sum[0] / n, sum[1] / n, sum[2] / n];
    // Match numpy std over the flattened Lab array, not per-channel std.
    var flatMean = (sum[0] + sum[1] + sum[2]) / (n * 3);
    var varsum = 0;
    for (var k = 0; k < n; k++) {
      var q = k * 3;
      var d0 = lab[q] - flatMean, d1 = lab[q + 1] - flatMean, d2 = lab[q + 2] - flatMean;
      varsum += d0 * d0 + d1 * d1 + d2 * d2;
    }
    var tex = Math.sqrt(varsum / (n * 3));
    var histA = new Float32Array(16), histB = new Float32Array(16);
    var countA = 0, countB = 0;
    for (var hix = 0; hix < n; hix++) {
      var aa = lab[hix * 3 + 1], bb = lab[hix * 3 + 2];
      if (aa >= -80 && aa < 80) { histA[Math.min(15, Math.floor((aa + 80) / 160 * 16))]++; countA++; }
      if (bb >= -80 && bb < 80) { histB[Math.min(15, Math.floor((bb + 80) / 160 * 16))]++; countB++; }
    }
    if (countA) for (var ha = 0; ha < 16; ha++) histA[ha] /= countA;
    if (countB) for (var hb = 0; hb < 16; hb++) histB[hb] /= countB;
    var gx = new Float32Array(n), gy = new Float32Array(n);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var idx = y * w + x;
        var Lft = lab[(y * w + Math.max(0, x - 1)) * 3];
        var Rgt = lab[(y * w + Math.min(w - 1, x + 1)) * 3];
        var Up = lab[(Math.max(0, y - 1) * w + x) * 3];
        var Dn = lab[(Math.min(h - 1, y + 1) * w + x) * 3];
        gx[idx] = (x === 0 || x === w - 1) ? (x === 0 ? Rgt - lab[idx * 3] : lab[idx * 3] - Lft) : (Rgt - Lft) / 2;
        gy[idx] = (y === 0 || y === h - 1) ? (y === 0 ? Dn - lab[idx * 3] : lab[idx * 3] - Up) : (Dn - Up) / 2;
      }
    }
    var bins = 9, cell = 8, ny = Math.floor(h / cell), nx = Math.floor(w / cell);
    var hog = new Float32Array(ny * nx * bins);
    for (var cy = 0; cy < ny; cy++) {
      for (var cx = 0; cx < nx; cx++) {
        for (var yy = 0; yy < cell; yy++) {
          for (var xx = 0; xx < cell; xx++) {
            var id = (cy * cell + yy) * w + (cx * cell + xx);
            var mag = Math.hypot(gx[id], gy[id]);
            var ang = Math.atan2(gy[id], gx[id]);
            if (ang < 0) ang += Math.PI;
            if (ang >= Math.PI) ang -= Math.PI;
            var bi = Math.min(bins - 1, Math.floor(ang / Math.PI * bins));
            hog[(cy * nx + cx) * bins + bi] += mag;
          }
        }
      }
    }
    var norm = 0;
    for (var hi = 0; hi < hog.length; hi++) norm += hog[hi] * hog[hi];
    norm = Math.sqrt(norm) + 1e-6;
    for (var hj = 0; hj < hog.length; hj++) hog[hj] /= norm;
    var small = resizeBilinearRGB(img, 16, 16);
    var smallLab = [[], [], []];
    for (var s = 0; s < 256; s++) {
      var LL = rgbToLabPixel(small.data[s * 3], small.data[s * 3 + 1], small.data[s * 3 + 2]);
      smallLab[0].push(LL[0]); smallLab[1].push(LL[1]); smallLab[2].push(LL[2]);
    }
    return { mean: mean, histA: histA, histB: histB, hog: hog, small: smallLab, tex: tex };
  }

  function scorePair(of, rf) {
    var ns = [ncc(of.small[0], rf.small[0]), ncc(of.small[1], rf.small[1]), ncc(of.small[2], rf.small[2])];
    var spat = (ns[0] + 2 * ns[1] + 2 * ns[2]) / 5;
    var hog = 0;
    for (var i = 0; i < of.hog.length; i++) hog += of.hog[i] * rf.hog[i];
    var hist = 0;
    for (var b = 0; b < 16; b++) hist += Math.min(of.histA[b], rf.histA[b]) + Math.min(of.histB[b], rf.histB[b]);
    hist *= 0.5;
    var d0 = of.mean[0] - rf.mean[0], d1 = of.mean[1] - rf.mean[1], d2 = of.mean[2] - rf.mean[2];
    var dist = Math.sqrt((0.5 * d0) * (0.5 * d0) + d1 * d1 + d2 * d2);
    var color = Math.exp(-dist / 28);
    var tex = Math.min(of.tex, rf.tex);
    if (tex < 12) return 0.72 * color + 0.28 * hist;
    return 0.62 * ((spat + 1) / 2) + 0.28 * hog + 0.10 * color;
  }

  var refCache = null;
  function buildRefFeatures(refs) {
    if (refCache && refCache.key === refs) return refCache;
    var crops = [0.03, 0.08];
    var feats = { 0.03: [], 0.08: [] };
    for (var a = 0; a < 6; a++) {
      var img = rgbImage(refs["ABCDEF".charAt(a)]);
      for (var ci = 0; ci < crops.length; ci++) {
        var frac = crops[ci];
        for (var k = 0; k < 9; k++) {
          var cell = cropCell(img, k, frac, 96);
          for (var rot = 0; rot < 4; rot++) feats[frac].push(features(rotateCW(cell, rot)));
        }
      }
    }
    refCache = { key: refs, feats: feats };
    return refCache;
  }

  function buildScores(warps, refs) {
    var cache = buildRefFeatures(refs);
    var scores = [];
    var crops = [0.03, 0.08];
    for (var p = 0; p < 6; p++) {
      var img = rgbImage(warps[p]);
      var obs = { 0.03: [], 0.08: [] };
      for (var k = 0; k < 9; k++) {
        obs[0.03].push(features(cropCell(img, k, 0.03, 96)));
        obs[0.08].push(features(cropCell(img, k, 0.08, 96)));
      }
      for (var cell = 0; cell < 9; cell++) {
        var row = [];
        for (var t = 0; t < 54; t++) {
          var rots = [];
          for (var ri = 0; ri < 4; ri++) {
            var s0 = scorePair(obs[0.03][cell], cache.feats[0.03][t * 4 + ri]);
            var s1 = scorePair(obs[0.08][cell], cache.feats[0.08][t * 4 + ri]);
            rots.push((s0 + s1) / 2);
          }
          row.push(rots);
        }
        scores.push(row);
      }
    }
    return scores;
  }

  function hungarian(score) {
    var n = score.length;
    var max = -Infinity;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) if (score[i][j] > max) max = score[i][j];
    var cost = [];
    for (var r = 0; r < n; r++) {
      cost[r] = [];
      for (var c = 0; c < n; c++) cost[r][c] = max - score[r][c];
    }
    var u = new Array(n + 1).fill(0);
    var v = new Array(n + 1).fill(0);
    var p = new Array(n + 1).fill(0);
    var way = new Array(n + 1).fill(0);
    for (var i1 = 1; i1 <= n; i1++) {
      p[0] = i1;
      var j0 = 0;
      var minv = new Array(n + 1).fill(Infinity);
      var used = new Array(n + 1).fill(false);
      do {
        used[j0] = true;
        var i0 = p[j0];
        var delta = Infinity, j1 = 0;
        for (var j = 1; j <= n; j++) {
          if (!used[j]) {
            var cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
            if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
            if (minv[j] < delta) { delta = minv[j]; j1 = j; }
          }
        }
        for (var j2 = 0; j2 <= n; j2++) {
          if (used[j2]) { u[p[j2]] += delta; v[j2] -= delta; }
          else minv[j2] -= delta;
        }
        j0 = j1;
      } while (p[j0] !== 0);
      do {
        var j3 = way[j0];
        p[j0] = p[j3];
        j0 = j3;
      } while (j0 !== 0);
    }
    var assign = new Array(n);
    for (var j4 = 1; j4 <= n; j4++) assign[p[j4] - 1] = j4 - 1;
    return assign;
  }

  function geom() {
    var cells = [];
    for (var f = 0; f < 6; f++) {
      for (var i = 0; i < 9; i++) {
        var r = Math.floor(i / 3), c = i % 3;
        cells.push({
          idx: f * 9 + i,
          pos: [
            NORMAL[f][0] + READ_RIGHT[f][0] * (c - 1) + READ_UP[f][0] * (1 - r),
            NORMAL[f][1] + READ_RIGHT[f][1] * (c - 1) + READ_UP[f][1] * (1 - r),
            NORMAL[f][2] + READ_RIGHT[f][2] * (c - 1) + READ_UP[f][2] * (1 - r)
          ],
          n: NORMAL[f].slice(),
          up: READ_UP[f].slice()
        });
      }
    }
    return cells;
  }

  function key3(v) { return v[0] + "," + v[1] + "," + v[2]; }

  function rotations() {
    var mats = [];
    var perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    for (var p = 0; p < perms.length; p++) {
      for (var bits = 0; bits < 8; bits++) {
        var signs = [(bits & 1) ? 1 : -1, (bits & 2) ? 1 : -1, (bits & 4) ? 1 : -1];
        var M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        for (var i = 0; i < 3; i++) M[i][perms[p][i]] = signs[i];
        var det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
        if (Math.round(det) === 1) mats.push(M);
      }
    }
    return mats;
  }

  function matVec(M, v) {
    return [
      M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
      M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
      M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]
    ];
  }

  function photoVectors(face, q) {
    var up = READ_UP[face], right = READ_RIGHT[face];
    var ups = [up, [-right[0], -right[1], -right[2]], [-up[0], -up[1], -up[2]], right];
    var rights = [right, up, [-right[0], -right[1], -right[2]], [-up[0], -up[1], -up[2]]];
    return [ups[q], rights[q]];
  }

  function readingRC(pr, pc, q) {
    var r = pr, c = pc;
    for (var i = 0; i < q; i++) { var nr = 2 - c, nc = r; r = nr; c = nc; }
    return [r, c];
  }

  function expectedRot(artUp, photoUp, photoRight) {
    function eq(a, b) { return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; }
    if (eq(artUp, photoUp)) return 0;
    if (eq(artUp, photoRight)) return 1;
    if (eq(artUp, [-photoUp[0], -photoUp[1], -photoUp[2]])) return 2;
    if (eq(artUp, [-photoRight[0], -photoRight[1], -photoRight[2]])) return 3;
    return null;
  }

  function assignCenters(scores, locks) {
    var M = [];
    for (var p = 0; p < 6; p++) {
      M[p] = [];
      for (var a = 0; a < 6; a++) {
        var row = scores[p * 9 + 4][a * 9 + 4];
        M[p][a] = Math.max(row[0], row[1], row[2], row[3]);
      }
      var lock = locks && locks[p * 9 + 4];
      if (lock) {
        var lockedArt = Math.floor(lock.artTile / 9);
        for (var aa = 0; aa < 6; aa++) if (aa !== lockedArt) M[p][aa] = -1e9;
      }
    }
    var assign = hungarian(M);
    var centers = [], photoEngine = [];
    for (var i = 0; i < 6; i++) {
      var art = "ABCDEF".charAt(assign[i]);
      centers.push(art);
      photoEngine.push(ART.indexOf(art));
    }
    if (locks) {
      var used = {};
      for (var p2 = 0; p2 < 6; p2++) {
        var lock2 = locks[p2 * 9 + 4];
        if (!lock2) continue;
        if (Math.floor(lock2.artTile / 9) !== ART_INDEX[centers[p2]]) return null;
        if (used[centers[p2]]) return null;
        used[centers[p2]] = true;
      }
    }
    return { centers: centers, photoEngine: photoEngine, matrix: M };
  }

  function rankedCandidates(scores, obs) {
    var list = [];
    for (var t = 0; t < 54; t++) {
      for (var ri = 0; ri < 4; ri++) {
        list.push({ tile: ART_TO_ENG[t], artTile: t, rot: ri, rotation_cw: ri * 90, score: scores[obs][t][ri] });
      }
    }
    list.sort(function (a, b) { return b.score - a.score; });
    return list;
  }

  function lockBlocks(locks, obs, artTile, rot) {
    if (!locks) return false;
    var lock = locks[obs];
    if (lock && (lock.artTile !== artTile || lock.rot !== rot)) return true;
    for (var i = 0; i < 54; i++) {
      if (i !== obs && locks[i] && locks[i].artTile === artTile) return true;
    }
    return false;
  }

  function recognizeScores(scores, names, locks) {
    names = names || ["face1", "face2", "face3", "face4", "face5", "face6"];
    var centerInfo = assignCenters(scores, locks);
    if (!centerInfo) return { ok: false, error: "locked centers conflict", scores: scores };
    var G = geom();
    var byPosN = {};
    var groups = {};
    for (var gi = 0; gi < G.length; gi++) {
      var g = G[gi];
      byPosN[key3(g.pos) + "|" + key3(g.n)] = g;
      var pk = key3(g.pos);
      if (!groups[pk]) groups[pk] = [];
      groups[pk].push(g);
    }
    var cornersHome = [], edgesHome = [];
    Object.keys(groups).forEach(function (pk) {
      var pos = pk.split(",").map(Number);
      var nz = (pos[0] ? 1 : 0) + (pos[1] ? 1 : 0) + (pos[2] ? 1 : 0);
      if (nz === 3) cornersHome.push(pos);
      else if (nz === 2) edgesHome.push(pos);
    });
    function cmpPos(a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; }
    cornersHome.sort(cmpPos); edgesHome.sort(cmpPos);
    var Rots = rotations();

    function placements(homes) {
      var out = [];
      for (var si = 0; si < homes.length; si++) {
        for (var pj = 0; pj < homes.length; pj++) {
          var opts = [];
          var hpos = homes[pj], spos = homes[si];
          for (var ri = 0; ri < Rots.length; ri++) {
            var R = Rots[ri];
            var moved = matVec(R, hpos);
            if (moved[0] !== spos[0] || moved[1] !== spos[1] || moved[2] !== spos[2]) continue;
            var stickers = [];
            var ok = true;
            var members = groups[key3(hpos)];
            for (var m = 0; m < members.length; m++) {
              var hg = members[m];
              var cn = matVec(R, hg.n);
              var cg = byPosN[key3(spos) + "|" + key3(cn)];
              if (!cg) { ok = false; break; }
              stickers.push({ eng: cg.idx, tile: hg.idx, artUp: matVec(R, hg.up) });
            }
            if (ok) opts.push(stickers);
          }
          out.push({ si: si, pj: pj, opts: opts });
        }
      }
      return out;
    }
    var cornerPlace = placements(cornersHome);
    var edgePlace = placements(edgesHome);

    var best = null;
    for (var code = 0; code < 4096; code++) {
      var qs = [(code >> 10) & 3, (code >> 8) & 3, (code >> 6) & 3, (code >> 4) & 3, (code >> 2) & 3, code & 3];
      var engPhoto = new Array(54);
      for (var pi = 0; pi < 6; pi++) {
        var face = centerInfo.photoEngine[pi];
        var vec = photoVectors(face, qs[pi]);
        for (var k = 0; k < 9; k++) {
          var rc = readingRC(Math.floor(k / 3), k % 3, qs[pi]);
          engPhoto[face * 9 + rc[0] * 3 + rc[1]] = { obs: pi * 9 + k, up: vec[0], right: vec[1] };
        }
      }
      function matrix(homes, place) {
        var n = homes.length;
        var M = [];
        var choice = [];
        for (var i = 0; i < n; i++) { M[i] = []; choice[i] = []; for (var j = 0; j < n; j++) { M[i][j] = -1e9; choice[i][j] = null; } }
        for (var p = 0; p < place.length; p++) {
          var item = place[p];
          var bestS = -1e9, bestMap = null;
          for (var o = 0; o < item.opts.length; o++) {
            var stickers = item.opts[o];
            var total = 0, mapping = [], ok = true;
            for (var s = 0; s < stickers.length; s++) {
              var st = stickers[s];
              var ph = engPhoto[st.eng];
              var er = expectedRot(st.artUp, ph.up, ph.right);
              if (er == null) { ok = false; break; }
              if (lockBlocks(locks, ph.obs, ENG_TO_ART[st.tile], er)) { ok = false; break; }
              total += scores[ph.obs][ENG_TO_ART[st.tile]][er];
              mapping.push({ obs: ph.obs, tile: st.tile, rot: er });
            }
            if (ok && total > bestS) { bestS = total; bestMap = mapping; }
          }
          M[item.si][item.pj] = bestS;
          choice[item.si][item.pj] = bestMap;
        }
        return { M: M, choice: choice };
      }
      var Mc = matrix(cornersHome, cornerPlace);
      var Me = matrix(edgesHome, edgePlace);
      var ac = hungarian(Mc.M);
      var ae = hungarian(Me.M);
      var total = 0;
      for (var c = 0; c < 8; c++) total += Mc.M[c][ac[c]];
      for (var e = 0; e < 12; e++) total += Me.M[e][ae[e]];
      var feasible = true;
      for (var c0 = 0; c0 < 8; c0++) if (Mc.M[c0][ac[c0]] < -1e8) feasible = false;
      for (var e0 = 0; e0 < 12; e0++) if (Me.M[e0][ae[e0]] < -1e8) feasible = false;
      if (feasible && (!best || total > best.total)) best = { total: total, qs: qs, ac: ac, ae: ae, Mc: Mc, Me: Me, engPhoto: engPhoto };
    }
    if (!best) return { ok: false, error: "no assignment matches the locked cells", scores: scores };

    var pred = new Array(54);
    var pieces = [];
    function record(homes, assign, pack, kind) {
      for (var si = 0; si < homes.length; si++) {
        var pj = assign[si];
        var mapping = pack.choice[si][pj];
        var sc = pack.M[si][pj];
        var second = -Infinity;
        var alternatives = [];
        for (var j = 0; j < homes.length; j++) {
          if (j === pj) continue;
          if (pack.M[si][j] > second) second = pack.M[si][j];
          alternatives.push({ home: homes[j].slice(), score: pack.M[si][j], stickers: pack.choice[si][j] });
        }
        alternatives.sort(function (a, b) { return b.score - a.score; });
        var gap = sc - second;
        var stickers = [];
        for (var m = 0; m < mapping.length; m++) {
          var mp = mapping[m];
          var photo = Math.floor(mp.obs / 9);
          var index = mp.obs % 9;
          pred[mp.obs] = {
            photo: names[photo],
            index: index,
            cell: POS[index],
            tile: mp.tile,
            engineTile: mp.tile,
            artTile: ENG_TO_ART[mp.tile],
            label: ART.charAt(Math.floor(mp.tile / 9)) + "-" + POS[mp.tile % 9],
            rotation_cw: mp.rot * 90,
            rot: mp.rot,
            piece_score: sc,
            second_score: second,
            gap: gap,
            kind: kind,
            candidates: rankedCandidates(scores, mp.obs)
          };
          stickers.push(pred[mp.obs]);
        }
        pieces.push({
          kind: kind,
          slot: homes[si].slice(),
          home: homes[pj].slice(),
          score: sc,
          second: second,
          gap: gap,
          stickers: stickers,
          alternatives: alternatives.slice(0, 5)
        });
      }
    }
    record(cornersHome, best.ac, best.Mc, "corner");
    record(edgesHome, best.ae, best.Me, "edge");
    for (var photo = 0; photo < 6; photo++) {
      var obs = photo * 9 + 4;
      var art = centerInfo.centers[photo];
      var artTile = ART_INDEX[art] * 9 + 4;
      var engineTile = ART_TO_ENG[artTile];
      var row = scores[obs][artTile];
      var order = [0, 1, 2, 3].sort(function (a, b) { return row[b] - row[a]; });
      var centerRot = order[0];
      if (locks && locks[obs]) centerRot = locks[obs].rot;
      pred[obs] = {
        photo: names[photo],
        index: 4,
        cell: "中",
        tile: engineTile,
        engineTile: engineTile,
        artTile: artTile,
        label: art + "-中",
        rotation_cw: centerRot * 90,
        rot: centerRot,
        piece_score: row[centerRot],
        second_score: row[order[0] === centerRot ? order[1] : order[0]],
        gap: row[centerRot] - row[order[0] === centerRot ? order[1] : order[0]],
        kind: "center",
        candidates: rankedCandidates(scores, obs)
      };
    }
    if (locks) {
      for (var li = 0; li < 54; li++) {
        if (!locks[li]) continue;
        if (!pred[li] || pred[li].artTile !== locks[li].artTile || pred[li].rot !== locks[li].rot) {
          return { ok: false, error: "locked cell was not preserved", scores: scores };
        }
      }
    }
    return {
      ok: true,
      centers: centerInfo.centers,
      centerMatrix: centerInfo.matrix,
      photoEngine: centerInfo.photoEngine,
      orientation_q: best.qs,
      best_total: best.total,
      pred: pred,
      pieces: pieces,
      scores: scores
    };
  }

  function cellKind(index) {
    if (index === 4) return "center";
    if (index === 0 || index === 2 || index === 6 || index === 8) return "corner";
    return "edge";
  }

  function tileKind(artTile) {
    var pos = artTile % 9;
    if (pos === 4) return "center";
    if (pos === 0 || pos === 2 || pos === 6 || pos === 8) return "corner";
    return "edge";
  }

  function legalCandidates(scores, obs, locks, pieces) {
    var lockedTiles = {};
    if (locks) {
      for (var i = 0; i < 54; i++) {
        if (i !== obs && locks[i]) lockedTiles[locks[i].artTile] = true;
      }
    }
    var kind = cellKind(obs % 9);
    var seen = {};
    var out = [];
    function add(artTile, rot, score, source) {
      var key = artTile + ":" + rot;
      if (seen[key]) return;
      if (lockedTiles[artTile]) return;
      if (tileKind(artTile) !== kind) return;
      seen[key] = true;
      out.push({
        tile: ART_TO_ENG[artTile],
        artTile: artTile,
        rot: rot,
        rotation_cw: rot * 90,
        score: score,
        source: source
      });
    }
    var ranked = rankedCandidates(scores, obs);
    for (var r = 0; r < ranked.length; r++) add(ranked[r].artTile, ranked[r].rot, ranked[r].score, "rank");
    if (pieces) {
      for (var p = 0; p < pieces.length; p++) {
        var alts = pieces[p].alternatives || [];
        for (var a = 0; a < alts.length; a++) {
          var stickers = alts[a].stickers || [];
          for (var s = 0; s < stickers.length; s++) {
            var st = stickers[s];
            if (!st || st.obs !== obs) continue;
            add(ENG_TO_ART[st.tile], st.rot, alts[a].score, "piece");
          }
        }
      }
    }
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  function reassignLocked(scores, locks, names) {
    var result = recognizeScores(scores, names, locks);
    if (!result || result.ok === false) return result;
    result.engineCells = cellsForEngine(result);
    return result;
  }

  function cellsForEngine(result) {
    var cells = new Array(54);
    for (var pi = 0; pi < 6; pi++) {
      var face = result.photoEngine[pi];
      var q = result.orientation_q[pi];
      var vec = photoVectors(face, q);
      for (var k = 0; k < 9; k++) {
        var pred = result.pred[pi * 9 + k];
        var rc = readingRC(Math.floor(k / 3), k % 3, q);
        var eng = face * 9 + rc[0] * 3 + rc[1];
        var up;
        if (pred.rotation_cw === 0) up = vec[0];
        else if (pred.rotation_cw === 90) up = vec[1];
        else if (pred.rotation_cw === 180) up = [-vec[0][0], -vec[0][1], -vec[0][2]];
        else up = [-vec[1][0], -vec[1][1], -vec[1][2]];
        var rot = 0;
        var readUp = READ_UP[face], readRight = READ_RIGHT[face];
        if (up[0] === readUp[0] && up[1] === readUp[1] && up[2] === readUp[2]) rot = 0;
        else if (up[0] === readRight[0] && up[1] === readRight[1] && up[2] === readRight[2]) rot = 1;
        else if (up[0] === -readUp[0] && up[1] === -readUp[1] && up[2] === -readUp[2]) rot = 2;
        else rot = 3;
        cells[eng] = {
          tile: pred.engineTile,
          rot: rot,
          confidence: Math.max(0, pred.gap),
          low: pred.gap < 0,
          gap: pred.gap,
          candidates: pred.candidates,
          label: pred.label,
          photo: pred.photo,
          index: pred.index
        };
      }
    }
    return cells;
  }

  function recognizeWarps(warps, refs, names) {
    var scores = buildScores(warps, refs);
    var result = recognizeScores(scores, names);
    result.engineCells = cellsForEngine(result);
    return result;
  }

  function recognizePhotos(photos, refs, names) {
    var warps = [];
    var detections = [];
    for (var i = 0; i < photos.length; i++) {
      var dw = detectAndWarp(photos[i]);
      detections.push(dw);
      if (!dw.ok) return { ok: false, error: "detection failed", detections: detections };
      warps.push(dw.warped);
    }
    var result = recognizeWarps(warps, refs, names);
    result.ok = true;
    result.detections = detections;
    result.warps = warps;
    return result;
  }

  var api = {
    ART: ART,
    ENG_TO_ART: ENG_TO_ART,
    ART_TO_ENG: ART_TO_ENG,
    detect: detect,
    warp: warp,
    warpPhoto: warpPhoto,
    detectAndWarp: detectAndWarp,
    buildScores: buildScores,
    prepareRefs: buildRefFeatures,
    recognizeScores: recognizeScores,
    reassignLocked: reassignLocked,
    legalCandidates: legalCandidates,
    recognizeWarps: recognizeWarps,
    recognizePhotos: recognizePhotos,
    cellsForEngine: cellsForEngine,
    rgbImage: rgbImage,
    cropCell: cropCell,
    features: features,
    scorePair: scorePair,
    rotateCW: rotateCW
  };
  root.KumaRecognize = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
