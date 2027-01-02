/* Kumamon picture-cube guide UI. Traditional Chinese, mobile first. */
(function () {
  "use strict";

  var Kuma = window.KumaEngine;
  var Solid = window.SolidEngine;
  var FACE_INFO = Kuma.FACE_INFO;
  var MODE_KEY = "kumamon-cube-mode";
  var mode = "kuma";
  var solidSamples = [null, null, null, null, null, null];
  var solidCenters = null;
  var SOLID_SCAN = [
    { name: "上面" },
    { name: "右面" },
    { name: "前面" },
    { name: "下面" },
    { name: "左面" },
    { name: "後面" }
  ];
  var ART_ORDER = ["F", "D", "C", "A", "B", "E"];
  var faceImages = {};
  var pictureRefs = {};
  var pictureResult = null;
  var pictureReview = null;
  var artTileCanvases = null;
  var tileCanvases = [];
  var solverStarted = false;
  var solverReady = false;

  var scanIndex = 0;
  var scans = [null, null, null, null, null, null];
  var reviewCells = null;
  var stream = null;
  var cropState = null;
  var guide = null;

  var els = {};

  function $(id) { return document.getElementById(id); }

  function showScreen(name) {
    ["mode", "home", "solid-home", "scan", "crop", "review", "guide"].forEach(function (id) {
      $("screen-" + id).classList.toggle("active", id === name);
    });
    if (name !== "scan") stopCamera();
    if (name !== "guide") hideCelebration();
  }

  function setStatus(text) {
    $("status").textContent = text || "";
  }

  function imageDataFromImage(img) {
    var cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    var ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    var data = ctx.getImageData(0, 0, cv.width, cv.height);
    return { width: cv.width, height: cv.height, data: data.data };
  }

  function loadImages(done) {
    var left = ART_ORDER.length * 2;
    function finishOne() {
      left--;
      if (!left) {
        buildTiles();
        if (window.KumaRecognize && pictureRefs.A) {
          try { KumaRecognize.prepareRefs(pictureRefs); } catch (e) {}
        }
        done();
      }
    }
    ART_ORDER.forEach(function (art) {
      var img = new Image();
      img.onload = function () {
        faceImages[art] = img;
        finishOne();
      };
      img.onerror = finishOne;
      img.src = window.KUMA_FACES[art];
      var ref = new Image();
      ref.onload = function () {
        pictureRefs[art] = imageDataFromImage(ref);
        finishOne();
      };
      ref.onerror = finishOne;
      ref.src = window.KUMA_REFS[art];
    });
  }

  function buildTiles() {
    tileCanvases = [];
    for (var face = 0; face < 6; face++) {
      var img = faceImages[FACE_INFO[face].art];
      for (var i = 0; i < 9; i++) {
        var r = Math.floor(i / 3), c = i % 3;
        var src = document.createElement("canvas");
        src.width = 64; src.height = 64;
        var sctx = src.getContext("2d");
        var sw = img.width / 3, sh = img.height / 3;
        sctx.drawImage(img, c * sw, r * sh, sw, sh, 0, 0, 64, 64);
        var rots = [];
        for (var k = 0; k < 4; k++) {
          var cv = document.createElement("canvas");
          cv.width = 64; cv.height = 64;
          var ctx = cv.getContext("2d");
          ctx.translate(32, 32);
          ctx.rotate(k * Math.PI / 2);
          ctx.drawImage(src, -32, -32);
          rots.push(cv);
        }
        tileCanvases[face * 9 + i] = rots;
      }
    }
  }

  function drawTile(canvas, tile, rot) {
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (tile == null || !tileCanvases[tile]) {
      ctx.fillStyle = "#ddd";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }
    rot = ((rot % 4) + 4) % 4;
    ctx.drawImage(tileCanvases[tile][rot], 0, 0, canvas.width, canvas.height);
  }

  function startSolver() {
    if (solverStarted) return;
    solverStarted = true;
    setTimeout(function () {
      try {
        Kuma.ensureSolver(window.Cube);
        Kuma.buildGenerators();
        solverReady = true;
      } catch (e) {
        solverReady = false;
        setStatus("解題準備失敗，請重新整理頁面。");
      }
    }, 30);
  }

  /* ---------- recognition ---------- */
  function sampleCell(data, size, r, c) {
    var cell = size / 3;
    var inset = cell * 0.16;
    var x0 = c * cell + inset, y0 = r * cell + inset;
    var x1 = (c + 1) * cell - inset, y1 = (r + 1) * cell - inset;
    var feat = new Float32Array(16 * 16 * 3);
    for (var y = 0; y < 16; y++) {
      for (var x = 0; x < 16; x++) {
        var sx = Math.min(size - 1, Math.max(0, Math.round(x0 + (x + 0.5) * (x1 - x0) / 16)));
        var sy = Math.min(size - 1, Math.max(0, Math.round(y0 + (y + 0.5) * (y1 - y0) / 16)));
        var p = (sy * size + sx) * 4;
        var o = (y * 16 + x) * 3;
        feat[o] = data[p];
        feat[o + 1] = data[p + 1];
        feat[o + 2] = data[p + 2];
      }
    }
    return feat;
  }

  var templates = null;
  function buildTemplates() {
    if (templates) return templates;
    templates = [];
    for (var face = 0; face < 6; face++) {
      var img = faceImages[FACE_INFO[face].art];
      var cv = document.createElement("canvas");
      cv.width = 180; cv.height = 180;
      var ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0, 180, 180);
      var data = ctx.getImageData(0, 0, 180, 180).data;
      for (var i = 0; i < 9; i++) {
        templates.push(sampleCell(data, 180, Math.floor(i / 3), i % 3));
      }
    }
    return templates;
  }

  function rotFeat(feat, k) {
    k = ((k % 4) + 4) % 4;
    if (!k) return feat;
    var out = new Float32Array(feat.length);
    for (var y = 0; y < 16; y++) {
      for (var x = 0; x < 16; x++) {
        var sx, sy;
        if (k === 1) { sx = y; sy = 15 - x; }
        else if (k === 2) { sx = 15 - x; sy = 15 - y; }
        else { sx = 15 - y; sy = x; }
        var src = (sy * 16 + sx) * 3;
        var dst = (y * 16 + x) * 3;
        out[dst] = feat[src];
        out[dst + 1] = feat[src + 1];
        out[dst + 2] = feat[src + 2];
      }
    }
    return out;
  }

  function distFeat(a, b) {
    var sum = 0;
    for (var i = 0; i < a.length; i++) {
      var d = a[i] - b[i];
      sum += d * d;
    }
    return sum / a.length;
  }

  function matchFeat(feat) {
    var temps = buildTemplates();
    var best = { d: Infinity, tile: 0, rot: 0 };
    var second = Infinity;
    for (var t = 0; t < temps.length; t++) {
      for (var k = 0; k < 4; k++) {
        var d = distFeat(feat, rotFeat(temps[t], k));
        if (d < best.d) {
          second = best.d;
          best = { d: d, tile: t, rot: k };
        } else if (d < second) second = d;
      }
    }
    var gap = second - best.d;
    var confidence = Math.max(0, Math.min(1, gap / (best.d + 80)));
    return { tile: best.tile, rot: best.rot, confidence: confidence, distance: best.d, low: confidence < 0.08 || best.d > 1800 };
  }

  function recognizeCanvas(cv) {
    var ctx = cv.getContext("2d");
    var data = ctx.getImageData(0, 0, cv.width, cv.height).data;
    var cells = [];
    for (var i = 0; i < 9; i++) cells.push(matchFeat(sampleCell(data, cv.width, Math.floor(i / 3), i % 3)));
    return cells;
  }

  /* ---------- camera / crop ---------- */
  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    var video = $("camera");
    if (video) video.srcObject = null;
  }

  function startCamera() {
    var video = $("camera");
    var fallback = $("camera-fallback");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      fallback.hidden = false;
      video.hidden = true;
      return;
    }
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 1280 } }
    }).then(function (s) {
      stream = s;
      video.srcObject = s;
      video.hidden = false;
      fallback.hidden = true;
      return video.play();
    }).catch(function () {
      fallback.hidden = false;
      video.hidden = true;
    });
  }

  function renderScan() {
    $("scan-step").textContent = "第 " + (scanIndex + 1) + " / 6 面";
    var overlay = document.querySelector(".overlay");
    if (overlay) overlay.classList.toggle("grid", mode === "solid");
    var thumb = $("scan-ref");
    if (mode === "solid") {
      var solid = SOLID_SCAN[scanIndex];
      $("scan-title").textContent = "請拍「" + solid.name + "」";
      $("scan-help").textContent = "這一面轉哪個方向都可以，只要九個色塊都拍清楚。程式會自己判斷方向。";
      drawSolidThumb(thumb);
    } else {
      var info = FACE_INFO[scanIndex];
      $("scan-title").textContent = "請拍「" + info.name + "」";
      $("scan-help").textContent = "畫面上方對準「" + info.topHint + "」。中心應是" + info.detail + "。";
      drawFaceThumb(thumb, scanIndex);
    }
    startCamera();
  }

  function drawSolidThumb(canvas) {
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#2a2a2a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#ffe08a";
    ctx.lineWidth = 2;
    for (var i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(i * canvas.width / 3, 6);
      ctx.lineTo(i * canvas.width / 3, canvas.height - 6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(6, i * canvas.height / 3);
      ctx.lineTo(canvas.width - 6, i * canvas.height / 3);
      ctx.stroke();
    }
  }

  function drawFaceThumb(canvas, face) {
    var ctx = canvas.getContext("2d");
    var img = faceImages[FACE_INFO[face].art];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!img) return;
    var solvedRot = solvedReadingRot(face);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(solvedRot * Math.PI / 2);
    ctx.drawImage(img, -canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
    ctx.restore();
  }

  function solvedReadingRot(face) {
    return Kuma.readingRot(Kuma.PIC_UP[face], face);
  }

  function captureFrame() {
    var video = $("camera");
    if (!video.videoWidth) {
      setStatus("鏡頭還沒準備好，也可以改用相簿照片。");
      return;
    }
    var cv = document.createElement("canvas");
    cv.width = video.videoWidth;
    cv.height = video.videoHeight;
    cv.getContext("2d").drawImage(video, 0, 0);
    openCrop(cv);
  }

  function canvasImage(sourceCanvas) {
    var ctx = sourceCanvas.getContext("2d");
    var img = ctx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
    return { width: sourceCanvas.width, height: sourceCanvas.height, data: img.data };
  }

  function limitPictureCanvas(sourceCanvas) {
    var maxSide = Math.max(sourceCanvas.width, sourceCanvas.height);
    if (maxSide <= 1600) return sourceCanvas;
    var scale = 1600 / maxSide;
    var cv = document.createElement("canvas");
    cv.width = Math.round(sourceCanvas.width * scale);
    cv.height = Math.round(sourceCanvas.height * scale);
    cv.getContext("2d").drawImage(sourceCanvas, 0, 0, cv.width, cv.height);
    return cv;
  }

  function openCrop(sourceCanvas) {
    stopCamera();
    if (mode !== "solid") sourceCanvas = limitPictureCanvas(sourceCanvas);
    var detected = null;
    try {
      if (mode === "solid") detected = Solid.detectSolidQuad(canvasImage(sourceCanvas));
      else if (window.KumaRecognize) {
        var pictureDet = KumaRecognize.detect(canvasImage(sourceCanvas));
        if (pictureDet && pictureDet.ok && pictureDet.corners) {
          detected = {
            ok: true,
            corners: pictureDet.corners.map(function (p) { return { x: p[0], y: p[1] }; })
          };
        }
      }
    } catch (e) {
      detected = null;
    }
    var auto = !!(detected && detected.ok && detected.corners);
    cropState = {
      source: sourceCanvas,
      corners: auto ? detected.corners : defaultCorners(sourceCanvas.width, sourceCanvas.height),
      auto: auto
    };
    $("crop-help").textContent = auto
      ? "已自動找到方塊。如果框沒有包住這一面，再拖曳四個圓點。"
      : "沒有自動找到方塊，請拖曳四個圓點，讓框剛好包住這一面。";
    showScreen("crop");
    drawCrop();
  }

  function defaultCorners(w, h) {
    var side = Math.min(w, h) * 0.72;
    var x = (w - side) / 2, y = (h - side) / 2;
    return [
      { x: x, y: y },
      { x: x + side, y: y },
      { x: x + side, y: y + side },
      { x: x, y: y + side }
    ];
  }

  function drawCrop() {
    var canvas = $("crop-canvas");
    var src = cropState.source;
    var maxW = Math.min(window.innerWidth - 24, 520);
    var scale = maxW / src.width;
    canvas.width = Math.round(src.width * scale);
    canvas.height = Math.round(src.height * scale);
    canvas.dataset.scale = String(scale);
    var ctx = canvas.getContext("2d");
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#ffdf6b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    cropState.corners.forEach(function (p, i) {
      var x = p.x * scale, y = p.y * scale;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    cropState.corners.forEach(function (p) {
      ctx.fillStyle = "#ff7a59";
      ctx.beginPath();
      ctx.arc(p.x * scale, p.y * scale, 12, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function cropPointer(ev) {
    var canvas = $("crop-canvas");
    var rect = canvas.getBoundingClientRect();
    var scale = Number(canvas.dataset.scale || "1");
    var x = (ev.clientX - rect.left) * (canvas.width / rect.width) / scale;
    var y = (ev.clientY - rect.top) * (canvas.height / rect.height) / scale;
    return { x: x, y: y };
  }

  function bindCrop() {
    var canvas = $("crop-canvas");
    var drag = -1;
    function down(ev) {
      if (!cropState) return;
      var p = cropPointer(ev);
      var best = 0, bestD = Infinity;
      cropState.corners.forEach(function (c, i) {
        var d = (c.x - p.x) * (c.x - p.x) + (c.y - p.y) * (c.y - p.y);
        if (d < bestD) { bestD = d; best = i; }
      });
      drag = best;
      canvas.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    }
    function move(ev) {
      if (drag < 0 || !cropState) return;
      var p = cropPointer(ev);
      cropState.corners[drag] = {
        x: Math.max(0, Math.min(cropState.source.width, p.x)),
        y: Math.max(0, Math.min(cropState.source.height, p.y))
      };
      drawCrop();
      ev.preventDefault();
    }
    function up() { drag = -1; }
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
  }

  function warpCrop() {
    var src = cropState.source;
    var c = cropState.corners;
    var size = 180;
    var out = document.createElement("canvas");
    out.width = size; out.height = size;
    var sctx = src.getContext("2d");
    var srcData = sctx.getImageData(0, 0, src.width, src.height);
    var dst = out.getContext("2d").createImageData(size, size);
    var H = homography(
      [{ x: 0, y: 0 }, { x: size - 1, y: 0 }, { x: size - 1, y: size - 1 }, { x: 0, y: size - 1 }],
      c
    );
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var p = applyH(H, x, y);
        var rgba = sampleBilinear(srcData, p.x, p.y);
        var o = (y * size + x) * 4;
        dst.data[o] = rgba[0];
        dst.data[o + 1] = rgba[1];
        dst.data[o + 2] = rgba[2];
        dst.data[o + 3] = 255;
      }
    }
    out.getContext("2d").putImageData(dst, 0, 0);
    return out;
  }

  function homography(from, to) {
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var x = from[i].x, y = from[i].y, u = to[i].x, v = to[i].y;
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    var h = solveLinear(A, b);
    h.push(1);
    return h;
  }
  function applyH(h, x, y) {
    var w = h[6] * x + h[7] * y + h[8];
    return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
  }
  function solveLinear(A, b) {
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
  function sampleBilinear(img, x, y) {
    var w = img.width, h = img.height;
    if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return [30, 30, 30];
    var x0 = Math.floor(x), y0 = Math.floor(y);
    var dx = x - x0, dy = y - y0;
    function pix(px, py) {
      var o = (py * w + px) * 4;
      return [img.data[o], img.data[o + 1], img.data[o + 2]];
    }
    var p00 = pix(x0, y0), p10 = pix(x0 + 1, y0), p01 = pix(x0, y0 + 1), p11 = pix(x0 + 1, y0 + 1);
    var out = [0, 0, 0];
    for (var i = 0; i < 3; i++) {
      out[i] = p00[i] * (1 - dx) * (1 - dy) + p10[i] * dx * (1 - dy) + p01[i] * (1 - dx) * dy + p11[i] * dx * dy;
    }
    return out;
  }

  function warpPictureFace() {
    var src = canvasImage(cropState.source);
    var corners = cropState.corners.map(function (p) { return [p.x, p.y]; });
    var warped = KumaRecognize.warpPhoto(src, corners);
    var out = document.createElement("canvas");
    out.width = 600; out.height = 600;
    var img = out.getContext("2d").createImageData(600, 600);
    for (var i = 0, p = 0; i < warped.data.length; i += 3, p += 4) {
      img.data[p] = warped.data[i];
      img.data[p + 1] = warped.data[i + 1];
      img.data[p + 2] = warped.data[i + 2];
      img.data[p + 3] = 255;
    }
    out.getContext("2d").putImageData(img, 0, 0);
    return out;
  }

  function canvasToRecognizeImage(cv) {
    var raw = canvasImage(cv);
    return KumaRecognize.rgbImage(raw);
  }

  function runPictureRecognize() {
    var warps = [];
    for (var i = 0; i < 6; i++) warps.push(canvasToRecognizeImage(scans[i].canvas));
    pictureResult = KumaRecognize.recognizeWarps(warps, pictureRefs, ["第1張", "第2張", "第3張", "第4張", "第5張", "第6張"]);
    window.KumaPictureResult = pictureResult;
    return pictureResult;
  }

  function confirmCrop() {
    if (mode === "solid") {
      var warpedSolid = warpCrop();
      var raw = warpedSolid.getContext("2d").getImageData(0, 0, warpedSolid.width, warpedSolid.height);
      var lit = Solid.normalizeFaceLighting({ width: warpedSolid.width, height: warpedSolid.height, data: raw.data });
      solidSamples[scanIndex] = Solid.sampleFace(lit.data, warpedSolid.width);
      scans[scanIndex] = { canvas: warpedSolid, photo: cropState.source, samples: solidSamples[scanIndex] };
    } else {
      var warped = warpPictureFace();
      scans[scanIndex] = { canvas: warped, photo: cropState.source, corners: cropState.corners };
    }
    if (scanIndex < 5) {
      scanIndex++;
      showScreen("scan");
      renderScan();
    } else {
      if (mode === "solid") orientSolidSamples();
      if (mode !== "solid") {
        setStatus("正在辨識六面圖案…");
        try {
          runPictureRecognize();
          startPictureReview(scans.map(function (scan) { return scan.canvas; }));
          setStatus("");
        } catch (err) {
          setStatus("辨識失敗，請再檢查照片。");
        }
      }
      buildReviewFromScans();
      showScreen("review");
      renderReview();
    }
  }

  function orientSolidSamples() {
    var ready = solidSamples.every(function (face) { return face && face.length === 9; });
    if (!ready) return;
    var oriented = Solid.orientSolidScan(solidSamples);
    if (!oriented || !oriented.samples) return;
    solidSamples = oriented.samples;
    for (var f = 0; f < 6; f++) {
      if (scans[f]) scans[f].samples = solidSamples[f];
    }
  }

  function downloadScans() {
    var ready = scans.filter(function (scan) { return scan && scan.canvas; });
    if (!ready.length) {
      setStatus("還沒有掃描照片可以下載。");
      return;
    }
    var sheet = document.createElement("canvas");
    var cell = 180;
    sheet.width = cell * 3;
    sheet.height = cell * 2;
    var ctx = sheet.getContext("2d");
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    for (var i = 0; i < 6; i++) {
      if (!scans[i] || !scans[i].canvas) continue;
      var col = i % 3, row = Math.floor(i / 3);
      ctx.drawImage(scans[i].canvas, col * cell, row * cell, cell, cell);
    }
    var link = document.createElement("a");
    link.download = mode === "solid" ? "solid-cube-scans.jpg" : "kumamon-cube-scans.jpg";
    link.href = sheet.toDataURL("image/jpeg", 0.92);
    link.click();
  }

  function buildReviewFromScans() {
    reviewCells = [];
    if (mode === "solid") {
      var ready = solidSamples.every(function (face) { return face && face.length === 9; });
      if (!ready) {
        for (var n = 0; n < 54; n++) reviewCells.push({ face: null, rot: 0, confidence: 0, low: true });
        solidCenters = null;
        return;
      }
      var classified = Solid.classifyScan(solidSamples);
      solidCenters = classified.centers;
      reviewCells = classified.cells.map(function (cell) {
        return { face: cell.face, rot: 0, confidence: cell.confidence, low: cell.low, rgb: cell.rgb };
      });
      return;
    }
    if (pictureResult && pictureResult.engineCells) {
      reviewCells = pictureResult.engineCells.map(function (cell) {
        return {
          tile: cell.tile,
          rot: cell.rot,
          confidence: cell.confidence,
          low: cell.low,
          gap: cell.gap,
          candidates: cell.candidates
        };
      });
      return;
    }
    for (var f = 0; f < 6; f++) {
      var cells = scans[f] ? scans[f].cells : null;
      for (var i = 0; i < 9; i++) {
        if (!cells) reviewCells.push({ tile: null, rot: 0, confidence: 0, low: true });
        else reviewCells.push({
          tile: cells[i].tile,
          rot: cells[i].rot,
          confidence: cells[i].confidence,
          low: cells[i].low
        });
      }
    }
  }

  /* ---------- review ---------- */
  var pickerIndex = -1;
  function solidLabel(face) {
    var names = ["上面", "右面", "前面", "下面", "左面", "後面"];
    if (!solidCenters || !solidCenters[face]) return names[face];
    return names[face] + "·" + Solid.colorName(solidCenters[face]);
  }

  function drawSolidCell(canvas, face) {
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (face == null || !solidCenters || !solidCenters[face]) {
      ctx.fillStyle = "#ddd";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }
    ctx.fillStyle = Solid.cssColor(solidCenters[face]);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function buildArtTiles() {
    if (artTileCanvases || !pictureRefs.A) return;
    artTileCanvases = [];
    for (var a = 0; a < 6; a++) {
      var ref = pictureRefs["ABCDEF".charAt(a)];
      var base = document.createElement("canvas");
      base.width = ref.width; base.height = ref.height;
      var bctx = base.getContext("2d");
      var img = bctx.createImageData(ref.width, ref.height);
      var rgba = ref.data.length === ref.width * ref.height * 4;
      for (var i = 0; i < ref.width * ref.height; i++) {
        var src = rgba ? i * 4 : i * 3;
        var dst = i * 4;
        img.data[dst] = ref.data[src];
        img.data[dst + 1] = ref.data[src + 1];
        img.data[dst + 2] = ref.data[src + 2];
        img.data[dst + 3] = 255;
      }
      bctx.putImageData(img, 0, 0);
      for (var i = 0; i < 9; i++) {
        var r = Math.floor(i / 3), c = i % 3;
        var src = document.createElement("canvas");
        src.width = 64; src.height = 64;
        src.getContext("2d").drawImage(base, c * ref.width / 3, r * ref.height / 3, ref.width / 3, ref.height / 3, 0, 0, 64, 64);
        var rots = [];
        for (var k = 0; k < 4; k++) {
          var cv = document.createElement("canvas");
          cv.width = 64; cv.height = 64;
          var ctx = cv.getContext("2d");
          ctx.translate(32, 32);
          ctx.rotate(k * Math.PI / 2);
          ctx.drawImage(src, -32, -32);
          rots.push(cv);
        }
        artTileCanvases[a * 9 + i] = rots;
      }
    }
  }

  function drawArtTile(canvas, artTile, rot) {
    buildArtTiles();
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    rot = ((rot % 4) + 4) % 4;
    if (!artTileCanvases || !artTileCanvases[artTile]) {
      ctx.fillStyle = "#ddd";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }
    ctx.drawImage(artTileCanvases[artTile][rot], 0, 0, canvas.width, canvas.height);
  }

  function warpCanvasFromImage(image) {
    var rgb = KumaRecognize.rgbImage(image);
    var cv = document.createElement("canvas");
    cv.width = rgb.width; cv.height = rgb.height;
    var ctx = cv.getContext("2d");
    var data = ctx.createImageData(rgb.width, rgb.height);
    for (var i = 0, p = 0; i < rgb.data.length; i += 3, p += 4) {
      data.data[p] = rgb.data[i];
      data.data[p + 1] = rgb.data[i + 1];
      data.data[p + 2] = rgb.data[i + 2];
      data.data[p + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
    return cv;
  }

  function startPictureReview(warps) {
    pictureReview = {
      face: 0,
      locks: new Array(54).fill(null),
      confirmed: [false, false, false, false, false, false],
      warps: warps,
      changed: {},
      names: ["第1面", "第2面", "第3面", "第4面", "第5面", "第6面"]
    };
    mode = "kuma";
  }

  function currentPred() {
    return pictureResult && pictureResult.pred;
  }

  function applyPictureResult(next, previous) {
    var changed = {};
    if (previous && previous.pred && next && next.pred) {
      for (var i = 0; i < 54; i++) {
        if (!previous.pred[i] || !next.pred[i]) continue;
        if (previous.pred[i].label !== next.pred[i].label || previous.pred[i].rotation_cw !== next.pred[i].rotation_cw) changed[i] = true;
      }
    }
    pictureResult = next;
    window.KumaPictureResult = next;
    if (pictureReview) pictureReview.changed = changed;
    if (next && next.engineCells) {
      reviewCells = next.engineCells.map(function (cell) {
        return { tile: cell.tile, rot: cell.rot, confidence: cell.confidence, low: cell.low, gap: cell.gap, candidates: cell.candidates };
      });
    }
  }

  function reassignPicture() {
    if (!pictureResult || !pictureResult.scores || !pictureReview) return false;
    var previous = pictureResult;
    var next = KumaRecognize.reassignLocked(pictureResult.scores, pictureReview.locks, pictureReview.names);
    if (!next || next.ok === false) {
      $("review-error").textContent = "這樣改會和其他已確認的格子衝突，請換一個候選。";
      return false;
    }
    applyPictureResult(next, previous);
    return true;
  }

  function faceToRecheck() {
    if (!pictureReview) return 1;
    for (var f = 0; f < 6; f++) if (!pictureReview.confirmed[f]) return f + 1;
    var worst = 0, worstGap = Infinity;
    var pred = currentPred() || [];
    for (var i = 0; i < pred.length; i++) {
      if (pred[i] && pred[i].gap < worstGap) {
        worstGap = pred[i].gap;
        worst = Math.floor(i / 9);
      }
    }
    return worst + 1;
  }

  function renderPictureReview() {
    var box = $("face-review");
    var net = $("net");
    box.hidden = false;
    net.hidden = true;
    $("btn-solve").hidden = false;
    $("screen-review").querySelector("h2").textContent = "檢查每一面";
    var face = pictureReview.face;
    $("face-progress").textContent = "第 " + (face + 1) + " / 6 面";
    $("review-note").textContent = "左邊是照片格子，右邊是辨識結果。黃框表示比較沒把握。點右邊的圖案可以改正。";
    var host = $("face-cells");
    host.innerHTML = "";
    var pred = currentPred();
    var warp = pictureReview.warps[face];
    for (var i = 0; i < 9; i++) {
      (function (index) {
        var obs = face * 9 + index;
        var cell = pred[obs];
        var row = document.createElement("div");
        row.className = "face-row" + (cell.gap < 0 && !pictureReview.locks[obs] ? " low" : "") + (pictureReview.changed[obs] ? " changed" : "");
        row.setAttribute("data-obs", String(obs));
        var photo = document.createElement("canvas");
        photo.width = 56; photo.height = 56;
        var pctx = photo.getContext("2d");
        if (warp) {
          var s = warp.width / 3;
          pctx.drawImage(warp, (index % 3) * s, Math.floor(index / 3) * s, s, s, 0, 0, 56, 56);
        }
        var pick = document.createElement("button");
        pick.type = "button";
        pick.className = "face-pick";
        pick.setAttribute("data-obs", String(obs));
        pick.setAttribute("aria-label", "第 " + (face + 1) + " 面第 " + (index + 1) + " 格");
        var tile = document.createElement("canvas");
        tile.width = 56; tile.height = 56;
        drawArtTile(tile, cell.artTile, cell.rot);
        pick.appendChild(tile);
        var meta = document.createElement("div");
        meta.textContent = cell.label + " · " + cell.rotation_cw + "°" + (pictureReview.locks[obs] ? " · 已鎖定" : "");
        pick.addEventListener("click", function () { openPicturePicker(obs); });
        row.appendChild(photo);
        row.appendChild(pick);
        row.appendChild(meta);
        host.appendChild(row);
      })(i);
    }
    $("btn-face-back").disabled = face === 0;
    $("review-error").textContent = "";
    if (pictureReview.changed && Object.keys(pictureReview.changed).length) {
      setTimeout(function () {
        if (!pictureReview) return;
        pictureReview.changed = {};
        var rows = host.querySelectorAll(".face-row.changed");
        for (var n = 0; n < rows.length; n++) rows[n].classList.remove("changed");
      }, 900);
    }
  }

  function openPicturePicker(obs) {
    pickerIndex = obs;
    $("picker").hidden = false;
    $("btn-picker-rot").hidden = true;
    $("picker").querySelector(".note").textContent = "只列出還沒被其他已鎖定格子用掉的合法候選。點一下就鎖定這一格。";
    var grid = $("picker-grid");
    grid.innerHTML = "";
    var options = KumaRecognize.legalCandidates(pictureResult.scores, obs, pictureReview.locks, pictureResult.pieces);
    options.forEach(function (cand) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pick";
      btn.setAttribute("data-art-tile", String(cand.artTile));
      btn.setAttribute("data-rot", String(cand.rot));
      btn.setAttribute("aria-label", "候選 " + cand.artTile + " 轉 " + cand.rotation_cw);
      var cv = document.createElement("canvas");
      cv.width = 42; cv.height = 42;
      drawArtTile(cv, cand.artTile, cand.rot);
      btn.appendChild(cv);
      var cap = document.createElement("span");
      cap.className = "pick-rot";
      cap.textContent = cand.rotation_cw + "°";
      btn.appendChild(cap);
      btn.addEventListener("click", function () { choosePictureCandidate(obs, cand); });
      grid.appendChild(btn);
    });
    var cell = pictureResult.pred[obs];
    drawArtTile($("picker-preview"), cell.artTile, cell.rot);
  }

  function choosePictureCandidate(obs, cand) {
    var previousLocks = pictureReview.locks.slice();
    pictureReview.locks[obs] = { artTile: cand.artTile, rot: cand.rot };
    pictureReview.confirmed[Math.floor(obs / 9)] = false;
    if (!reassignPicture()) {
      pictureReview.locks = previousLocks;
      return;
    }
    closePicker();
    renderReview();
  }

  function confirmPictureFace() {
    var face = pictureReview.face;
    var pred = currentPred();
    for (var i = 0; i < 9; i++) {
      var obs = face * 9 + i;
      pictureReview.locks[obs] = { artTile: pred[obs].artTile, rot: pred[obs].rot };
    }
    pictureReview.confirmed[face] = true;
    if (!reassignPicture()) return;
    if (face < 5) {
      pictureReview.face = face + 1;
      renderReview();
      return;
    }
    renderReview();
    startSolve();
  }

  function redoPictureFace() {
    var face = pictureReview.face;
    for (var i = 0; i < 9; i++) pictureReview.locks[face * 9 + i] = null;
    pictureReview.confirmed[face] = false;
    reassignPicture();
    renderReview();
  }

  function renderReview() {
    if (mode !== "solid" && pictureReview && pictureResult && pictureResult.pred) {
      renderPictureReview();
      return;
    }
    $("face-review").hidden = true;
    $("net").hidden = false;
    var net = $("net");
    net.innerHTML = "";
    $("screen-review").querySelector("h2").textContent = mode === "solid" ? "檢查六面顏色" : "檢查六面圖案";
    var layout = [
      { face: 0, cls: "u" },
      { face: 4, cls: "l" },
      { face: 2, cls: "f" },
      { face: 1, cls: "r" },
      { face: 5, cls: "b" },
      { face: 3, cls: "d" }
    ];
    layout.forEach(function (item) {
      var box = document.createElement("div");
      box.className = "net-face " + item.cls;
      var label = document.createElement("div");
      label.className = "net-label";
      label.textContent = mode === "solid" ? solidLabel(item.face) : FACE_INFO[item.face].short;
      box.appendChild(label);
      var grid = document.createElement("div");
      grid.className = "net-grid";
      for (var i = 0; i < 9; i++) {
        (function (idx) {
          var cell = reviewCells[idx];
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "net-cell" + (cell.low ? " low" : "");
          btn.setAttribute("aria-label", (mode === "solid" ? solidLabel(item.face) : FACE_INFO[item.face].name) + " 第 " + ((idx % 9) + 1) + " 格");
          var cv = document.createElement("canvas");
          cv.width = 48; cv.height = 48;
          if (mode === "solid") drawSolidCell(cv, cell.face);
          else drawTile(cv, cell.tile, cell.rot);
          btn.appendChild(cv);
          btn.addEventListener("click", function () { openPicker(idx); });
          grid.appendChild(btn);
        })(item.face * 9 + i);
      }
      box.appendChild(grid);
      var rot = document.createElement("button");
      rot.type = "button";
      rot.className = "mini";
      rot.textContent = "轉這一面";
      rot.addEventListener("click", function () { rotateReviewFace(item.face); });
      box.appendChild(rot);
      net.appendChild(box);
    });
    var low = reviewCells.filter(function (c) { return c.low || (mode === "solid" ? c.face == null : c.tile == null); }).length;
    if (mode === "solid") {
      $("review-note").textContent = low
        ? "有 " + low + " 格比較沒把握，已用黃框標出。點格子可以改顏色。"
        : "請看每一格顏色是否正確。點格子可以改顏色，確認後再開始解題。";
    } else {
      $("review-note").textContent = low
        ? "有 " + low + " 格比較沒把握，已用黃框標出。點格子可以改圖案和方向。"
        : "請看每一格是否正確。點格子可以修改，確認後再開始解題。";
    }
    $("review-error").textContent = "";
  }

  function rotateReviewFace(face) {
    var old = reviewCells.slice(face * 9, face * 9 + 9);
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        var srcR = 2 - c, srcC = r;
        var src = old[srcR * 3 + srcC];
        if (mode === "solid") {
          reviewCells[face * 9 + r * 3 + c] = {
            face: src.face,
            rot: 0,
            confidence: src.confidence,
            low: src.low,
            rgb: src.rgb
          };
        } else {
          reviewCells[face * 9 + r * 3 + c] = {
            tile: src.tile,
            rot: ((src.rot || 0) + 1) % 4,
            confidence: src.confidence,
            low: src.low
          };
        }
      }
    }
    if (mode === "solid" && solidSamples[face]) {
      var rotated = [];
      for (var rr = 0; rr < 3; rr++) {
        for (var cc = 0; cc < 3; cc++) rotated[rr * 3 + cc] = solidSamples[face][(2 - cc) * 3 + rr];
      }
      solidSamples[face] = rotated;
      if (reviewCells[face * 9 + 4] && solidCenters) solidCenters[face] = solidSamples[face][4];
    }
    renderReview();
  }

  function openPicker(idx) {
    pickerIndex = idx;
    $("picker").hidden = false;
    var grid = $("picker-grid");
    grid.innerHTML = "";
    $("btn-picker-rot").hidden = mode === "solid";
    $("picker").querySelector(".note").textContent = mode === "solid"
      ? "點下面的顏色來更換。也可以再點同一格，依序換下一種顏色。"
      : "點下面的圖案來更換。方向不對就按「旋轉這一塊」。";
    if (mode === "solid") {
      if (!solidCenters) {
        solidCenters = [
          { r: 245, g: 245, b: 245 }, { r: 200, g: 30, b: 40 }, { r: 30, g: 150, b: 70 },
          { r: 245, g: 210, b: 40 }, { r: 240, g: 130, b: 30 }, { r: 40, g: 90, b: 190 }
        ];
      }
      for (var f = 0; f < 6; f++) {
        (function (face) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "pick solid-pick";
          btn.style.background = Solid.cssColor(solidCenters[face]);
          btn.setAttribute("aria-label", solidLabel(face));
          btn.addEventListener("click", function () {
            reviewCells[idx].face = face;
            reviewCells[idx].low = false;
            reviewCells[idx].confidence = 1;
            renderReview();
            openPicker(idx);
          });
          grid.appendChild(btn);
        })(f);
      }
      drawSolidCell($("picker-preview"), reviewCells[idx].face);
      return;
    }
    for (var t = 0; t < 54; t++) {
      (function (tile) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pick";
        var cv = document.createElement("canvas");
        cv.width = 42; cv.height = 42;
        drawTile(cv, tile, reviewCells[idx].rot || 0);
        btn.appendChild(cv);
        btn.addEventListener("click", function () {
          reviewCells[idx].tile = tile;
          reviewCells[idx].low = false;
          reviewCells[idx].confidence = 1;
          renderReview();
          openPicker(idx);
        });
        grid.appendChild(btn);
      })(t);
    }
    var preview = $("picker-preview");
    drawTile(preview, reviewCells[idx].tile, reviewCells[idx].rot || 0);
  }

  function closePicker() {
    $("picker").hidden = true;
    pickerIndex = -1;
  }

  function rotatePicked() {
    if (pickerIndex < 0) return;
    reviewCells[pickerIndex].rot = ((reviewCells[pickerIndex].rot || 0) + 1) % 4;
    reviewCells[pickerIndex].low = false;
    drawTile($("picker-preview"), reviewCells[pickerIndex].tile, reviewCells[pickerIndex].rot);
    renderReview();
  }

  function solidStateFromReview() {
    var colors = reviewCells.map(function (c) { return Solid.FACES[c.face]; }).join("");
    var cells = [];
    for (var i = 0; i < 54; i++) cells.push({ tile: reviewCells[i].face * 9 + 4, rot: 0 });
    return { colors: colors, state: Kuma.stateFromCells(cells) };
  }

  function startSolve() {
    var missing = reviewCells.some(function (c) { return mode === "solid" ? c.face == null : c.tile == null; });
    if (missing) {
      $("review-error").textContent = mode === "solid" ? "還有格子沒有顏色，請先補齊。" : "還有格子沒有圖案，請先補齊。";
      return;
    }
    $("review-error").textContent = "正在計算步驟，請稍候…";
    startSolver();
    var tries = 0;
    (function wait() {
      if (!solverReady) {
        tries++;
        if (tries > 200) {
          $("review-error").textContent = "解題準備太久，請重新整理後再試。";
          return;
        }
        setTimeout(wait, 50);
        return;
      }
      if (mode === "solid") {
        var packed = solidStateFromReview();
        var solidRes = Solid.solveSolid(packed.colors, window.Cube);
        if (!solidRes.ok) {
          $("review-error").textContent = solidRes.error;
          return;
        }
        beginGuide(packed.state, solidRes.moves);
        return;
      }
      var res = Kuma.solveCells(reviewCells, window.Cube);
      if (!res.ok) {
        $("review-error").textContent = pictureReview
          ? "這個狀態還不能解。請再檢查第 " + faceToRecheck() + " 面。"
          : res.error;
        return;
      }
      var solvedState = Kuma.stateFromCells(reviewCells);
      var verify = Kuma.cloneState(solvedState);
      Kuma.applyAlg(verify, res.solution);
      if (!Kuma.pictureSolved(verify)) {
        $("review-error").textContent = "步驟沒有把圖案轉回來。請再檢查第 " + faceToRecheck() + " 面。";
        return;
      }
      beginGuide(solvedState, res.moves);
    })();
  }

  /* ---------- 3D guide ---------- */
  function beginGuide(state, moves) {
    guide = {
      state: Kuma.cloneState(state),
      start: Kuma.cloneState(state),
      moves: moves,
      index: 0,
      yaw: -0.7,
      pitch: 0.55,
      anim: null,
      playing: false,
      timer: null,
      startedAt: Date.now(),
      celebrated: false
    };
    hideCelebration();
    showScreen("guide");
    renderGuide();
    drawCube();
    if (!moves.length) showCelebration();
  }

  function moveText(move) {
    var names = { U: "上面", R: "右面", F: "前面", D: "下面", L: "左面", B: "後面" };
    var face = names[move.charAt(0)];
    if (move.charAt(1) === "2") return face + "轉 180°";
    if (move.charAt(1) === "'") return face + "逆時針轉 90°";
    return face + "順時針轉 90°";
  }

  function renderGuide() {
    var total = guide.moves.length;
    if (mode === "solid") {
      var upName = solidCenters ? Solid.colorName(solidCenters[0]) : "上面";
      var frontName = solidCenters ? Solid.colorName(solidCenters[2]) : "前面";
      var leftName = solidCenters ? Solid.colorName(solidCenters[4]) : "左面";
      $("hold-guide").textContent = "請保持掃描時的拿法：上面中心是" + upName + "，前面中心是" + frontName + "，左面中心是" + leftName + "。轉的時候不要整顆換方向。";
    } else {
      $("hold-guide").textContent = "請保持：上面是黑色徽章，前面是紅色 GO TO，左面是綠色揮手。轉的時候不要整顆換方向。";
    }
    if (!total) {
      $("step-count").textContent = "已經完成";
      $("step-text").textContent = mode === "solid" ? "每一面都已經是同一色，不用再轉。" : "圖案已經是完成的樣子，不用再轉。";
      $("step-note").textContent = "";
    } else if (guide.index >= total) {
      $("step-count").textContent = "完成 " + total + " / " + total;
      $("step-text").textContent = mode === "solid" ? "六面都應該轉回同一色了。" : "六面圖案都應該轉回來了。";
      $("step-note").textContent = "如果還有一面不對，請按「我好像轉錯了」重新掃描。";
    } else {
      var mv = guide.moves[guide.index];
      $("step-count").textContent = "第 " + (guide.index + 1) + " / " + total + " 步";
      $("step-text").textContent = moveText(mv);
      $("step-note").textContent = "記號 " + mv + "。順時針是看著那一面來轉。";
    }
    $("btn-prev").disabled = guide.index <= 0 || !!guide.anim;
    $("btn-next").disabled = guide.index >= total || !!guide.anim;
  }

  function projectFactory(canvas) {
    var cx = canvas.width / 2, cy = canvas.height / 2 - 10;
    var scale = Math.min(canvas.width, canvas.height) * 0.165;
    var dist = 8.6;
    var cp = Math.cos(guide.pitch), sp = Math.sin(guide.pitch);
    var cyaw = Math.cos(guide.yaw), syaw = Math.sin(guide.yaw);
    // Orbit camera. Negative yaw looks from the left, positive pitch from above.
    var eye = [dist * syaw * cp, dist * sp, dist * cyaw * cp];
    var fx = -eye[0] / dist, fy = -eye[1] / dist, fz = -eye[2] / dist;
    var rx = -fz, rz = fx;
    var rl = Math.sqrt(rx * rx + rz * rz) || 1;
    rx /= rl; rz /= rl;
    var ux = -rz * fy;
    var uy = rz * fx - rx * fz;
    var uz = rx * fy;
    function project(p) {
      var vx = p[0] - eye[0], vy = p[1] - eye[1], vz = p[2] - eye[2];
      var camx = vx * rx + vz * rz;
      var camy = vx * ux + vy * uy + vz * uz;
      var camz = vx * fx + vy * fy + vz * fz;
      var persp = dist / Math.max(camz, 0.4);
      return { x: cx + camx * scale * persp, y: cy - camy * scale * persp, z: camz };
    }
    project.eye = eye;
    return project;
  }

  function faceCorners(facelet, stickerUp, turn) {
    var g = Kuma.GEOM[facelet];
    var n = g.n, up = Kuma.READ_UP[g.face], right = Kuma.READ_RIGHT[g.face];
    // Engine facelets sit on plane 1 with spacing 1, so each face spans 3.
    // Push the drawing plane out to 1.5 so neighboring faces meet at the edges.
    var pos = [g.pos[0] + n[0] * 0.5, g.pos[1] + n[1] * 0.5, g.pos[2] + n[2] * 0.5];
    var picUp = stickerUp;
    if (turn && Math.round(g.pos[0] * turn.axis[0] + g.pos[1] * turn.axis[1] + g.pos[2] * turn.axis[2]) === 1) {
      pos = rotateAround(pos, turn.axis, turn.angle);
      n = rotateAround(n, turn.axis, turn.angle);
      up = rotateAround(up, turn.axis, turn.angle);
      right = rotateAround(right, turn.axis, turn.angle);
      picUp = rotateAround(picUp, turn.axis, turn.angle);
    }
    function add(a, b, s) { return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]; }
    var c = [
      add(add(pos, right, -0.5), up, 0.5),
      add(add(pos, right, 0.5), up, 0.5),
      add(add(pos, right, 0.5), up, -0.5),
      add(add(pos, right, -0.5), up, -0.5)
    ];
    return { corners: c, n: n, up: up, right: right, picUp: picUp };
  }

  function tileTurn(picUp, up, right) {
    if (dot3(picUp, up) > 0.5) return 0;
    if (dot3(picUp, right) > 0.5) return 1;
    if (dot3(picUp, up) < -0.5) return 2;
    if (dot3(picUp, right) < -0.5) return 3;
    return 0;
  }

  function rotateAround(v, axis, angle) {
    var c = Math.cos(angle), s = Math.sin(angle);
    var cx = axis[1] * v[2] - axis[2] * v[1];
    var cy = axis[2] * v[0] - axis[0] * v[2];
    var cz = axis[0] * v[1] - axis[1] * v[0];
    var d = axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2];
    return [
      v[0] * c + cx * s + axis[0] * d * (1 - c),
      v[1] * c + cy * s + axis[1] * d * (1 - c),
      v[2] * c + cz * s + axis[2] * d * (1 - c)
    ];
  }

  function drawCube() {
    var canvas = $("cube");
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(280, Math.round(rect.width * dpr));
    canvas.height = Math.max(220, Math.round(rect.height * dpr));
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!guide) return;
    var proj = projectFactory(canvas);
    var fs = Kuma.snapshot(guide.state);
    var turn = guide.anim;
    var items = [];
    for (var i = 0; i < 54; i++) {
      var geom = faceCorners(i, fs[i].up, turn);
      var pts = geom.corners.map(proj);
      var depth = (pts[0].z + pts[1].z + pts[2].z + pts[3].z) / 4;
      var cx3 = (geom.corners[0][0] + geom.corners[1][0] + geom.corners[2][0] + geom.corners[3][0]) / 4;
      var cy3 = (geom.corners[0][1] + geom.corners[1][1] + geom.corners[2][1] + geom.corners[3][1]) / 4;
      var cz3 = (geom.corners[0][2] + geom.corners[1][2] + geom.corners[2][2] + geom.corners[3][2]) / 4;
      var facing = geom.n[0] * (proj.eye[0] - cx3) + geom.n[1] * (proj.eye[1] - cy3) + geom.n[2] * (proj.eye[2] - cz3);
      if (facing < 0.04) continue;
      items.push({ pts: pts, depth: depth, tile: fs[i].tile, rot: tileTurn(geom.picUp, geom.up, geom.right) });
    }
    items.sort(function (a, b) { return b.depth - a.depth; });
    items.forEach(function (item) {
      drawSticker(ctx, item.pts, item.tile, item.rot);
    });
    if (guide.index < guide.moves.length) drawArrow(ctx, proj, guide.moves[guide.index]);
  }

  function drawSticker(ctx, pts, tile, rot) {
    var canvasTile = tileCanvases[tile] ? tileCanvases[tile][rot] : null;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = "#d5d0c8";
    ctx.fill();
    if (mode === "solid") {
      var face = Math.floor(tile / 9);
      if (solidCenters && solidCenters[face]) {
        ctx.fillStyle = Solid.cssColor(solidCenters[face]);
        ctx.fill();
      }
    } else if (canvasTile && !window.KUMA_STROKE_ONLY) drawImageQuad(ctx, canvasTile, pts);
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var j = 1; j < 4; j++) ctx.lineTo(pts[j].x, pts[j].y);
    ctx.closePath();
    ctx.stroke();
  }

  function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  function drawAffinePatch(ctx, img, sx, sy, sw, sh, p00, p10, p01) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p10.x + (p01.x - p00.x), p10.y + (p01.y - p00.y));
    ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.clip();
    var dx1 = (p10.x - p00.x) / sw, dy1 = (p10.y - p00.y) / sw;
    var dx2 = (p01.x - p00.x) / sh, dy2 = (p01.y - p00.y) / sh;
    ctx.transform(dx1, dy1, dx2, dy2, p00.x - dx1 * sx - dx2 * sy, p00.y - dy1 * sx - dy2 * sy);
    ctx.drawImage(img, sx, sy, sw, sh, sx, sy, sw, sh);
    ctx.restore();
  }

  function inflatePatch(p00, p10, p11, p01, px) {
    var cx = (p00.x + p10.x + p11.x + p01.x) / 4;
    var cy = (p00.y + p10.y + p11.y + p01.y) / 4;
    function push(p) {
      var dx = p.x - cx, dy = p.y - cy;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      return { x: p.x + dx / len * px, y: p.y + dy / len * px };
    }
    return [push(p00), push(p10), push(p11), push(p01)];
  }

  function drawImageQuad(ctx, img, pts) {
    // A single affine map cannot follow a perspective quad, so the picture
    // slides off the sticker when a face is viewed at an angle. Subdivide the
    // sticker and place each patch with the quad homography. The sticker clip
    // keeps a patch from painting the neighbouring face, and a small overlap
    // hides the seams between patches.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.lineTo(pts[3].x, pts[3].y);
    ctx.closePath();
    ctx.clip();
    var H = homography(
      [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
      [{ x: pts[0].x, y: pts[0].y }, { x: pts[1].x, y: pts[1].y }, { x: pts[2].x, y: pts[2].y }, { x: pts[3].x, y: pts[3].y }]
    );
    var n = 8;
    var sw = img.width, sh = img.height;
    function corner(u, v) {
      var p = applyH(H, u, v);
      return { x: p.x, y: p.y };
    }
    for (var j = 0; j < n; j++) {
      for (var i = 0; i < n; i++) {
        var u0 = i / n, v0 = j / n, u1 = (i + 1) / n, v1 = (j + 1) / n;
        var q = inflatePatch(corner(u0, v0), corner(u1, v0), corner(u1, v1), corner(u0, v1), 0.85);
        drawAffinePatch(
          ctx, img,
          u0 * sw, v0 * sh, (u1 - u0) * sw, (v1 - v0) * sh,
          q[0], q[1], q[3]
        );
      }
    }
    ctx.restore();
  }

  function drawArrow(ctx, proj, move) {
    var face = Kuma.FACES.indexOf(move.charAt(0));
    var n = Kuma.NORMAL[face];
    var up = Kuma.READ_UP[face];
    var right = Kuma.READ_RIGHT[face];
    var center = [n[0] * 2.15, n[1] * 2.15, n[2] * 2.15];
    var a = proj(center);
    var dir = move.charAt(1) === "'" ? -1 : 1;
    var tip = proj([
      center[0] + right[0] * 0.7 * dir + up[0] * 0.15,
      center[1] + right[1] * 0.7 * dir + up[1] * 0.15,
      center[2] + right[2] * 0.7 * dir + up[2] * 0.15
    ]);
    ctx.strokeStyle = "#fff4c2";
    ctx.fillStyle = "#fff4c2";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  function animateMove(move, done) {
    var face = Kuma.FACES.indexOf(move.charAt(0));
    var times = move.charAt(1) === "2" ? 2 : 1;
    var dir = move.charAt(1) === "'" ? 1 : -1;
    var target = dir * times * Math.PI / 2;
    var start = performance.now();
    var dur = 380 * times;
    guide.anim = { axis: Kuma.NORMAL[face], angle: 0 };
    function frame(now) {
      var t = Math.min(1, (now - start) / dur);
      guide.anim.angle = target * t;
      drawCube();
      if (t < 1) requestAnimationFrame(frame);
      else {
        guide.anim = null;
        Kuma.applyMove(guide.state, move);
        drawCube();
        done();
      }
    }
    requestAnimationFrame(frame);
  }

  function goNext() {
    if (!guide || guide.anim || guide.index >= guide.moves.length) return;
    var mv = guide.moves[guide.index];
    animateMove(mv, function () {
      guide.index++;
      renderGuide();
      drawCube();
      if (guide.index >= guide.moves.length) showCelebration();
      else if (guide.playing) schedulePlay();
    });
    renderGuide();
  }
  function hideCelebration() {
    var box = $("celebrate");
    if (box) box.hidden = true;
    if (guide) guide.confettiOn = false;
  }

  function showCelebration() {
    if (!guide || guide.celebrated) return;
    guide.celebrated = true;
    guide.playing = false;
    stopPlay();
    $("btn-play").textContent = "自動播放";
    var steps = guide.moves.length;
    var seconds = Math.max(1, Math.round((Date.now() - (guide.startedAt || Date.now())) / 1000));
    $("celebrate-steps").textContent = steps ? ("一共 " + steps + " 步") : "不用轉，已經完成";
    $("celebrate-time").textContent = "用了 " + seconds + " 秒";
    $("celebrate").hidden = false;
    startConfetti();
  }

  function startConfetti() {
    var canvas = $("confetti");
    if (!canvas) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    var ctx = canvas.getContext("2d");
    var colors = mode === "solid" && solidCenters
      ? solidCenters.map(function (rgb) { return Solid.cssColor(rgb); })
      : ["#f4f1ea", "#d7263d", "#1f9d55", "#f2c230", "#f08a1a", "#2f6fdb", "#2b2418"];
    var bits = [];
    for (var i = 0; i < 90; i++) {
      bits.push({
        x: Math.random() * canvas.width,
        y: -Math.random() * canvas.height,
        r: 6 + Math.random() * 8,
        vy: 2.2 + Math.random() * 3.4,
        vx: -1.4 + Math.random() * 2.8,
        rot: Math.random() * Math.PI,
        vr: -0.08 + Math.random() * 0.16,
        color: colors[i % colors.length]
      });
    }
    var started = performance.now();
    guide.confettiOn = true;
    function frame(now) {
      if (!guide || !guide.confettiOn || $("celebrate").hidden) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      bits.forEach(function (bit) {
        bit.x += bit.vx * dpr;
        bit.y += bit.vy * dpr;
        bit.rot += bit.vr;
        if (bit.y > canvas.height + 20) bit.y = -12;
        ctx.save();
        ctx.translate(bit.x, bit.y);
        ctx.rotate(bit.rot);
        ctx.fillStyle = bit.color;
        ctx.fillRect(-bit.r, -bit.r * 0.6, bit.r * 2, bit.r * 1.2);
        ctx.restore();
      });
      if (now - started < 8000) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function goPrev() {
    if (!guide || guide.anim || guide.index <= 0) return;
    hideCelebration();
    if (guide) guide.celebrated = false;
    stopPlay();
    var mv = guide.moves[guide.index - 1];
    var inv = mv.charAt(1) === "2" ? mv : mv.charAt(1) === "'" ? mv.charAt(0) : mv.charAt(0) + "'";
    animateMove(inv, function () {
      guide.index--;
      renderGuide();
      drawCube();
    });
    renderGuide();
  }
  function schedulePlay() {
    stopPlay();
    if (!guide || guide.index >= guide.moves.length) { guide.playing = false; $("btn-play").textContent = "自動播放"; return; }
    guide.timer = setTimeout(goNext, 700);
  }
  function stopPlay() {
    if (guide && guide.timer) clearTimeout(guide.timer);
    if (guide) guide.timer = null;
  }
  function togglePlay() {
    if (!guide) return;
    guide.playing = !guide.playing;
    $("btn-play").textContent = guide.playing ? "暫停" : "自動播放";
    if (guide.playing) schedulePlay();
    else stopPlay();
  }

  function bindCubeDrag() {
    var canvas = $("cube");
    var last = null;
    canvas.addEventListener("pointerdown", function (ev) {
      last = { x: ev.clientX, y: ev.clientY };
      canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener("pointermove", function (ev) {
      if (!last || !guide) return;
      guide.yaw += (ev.clientX - last.x) * 0.01;
      guide.pitch += (ev.clientY - last.y) * 0.01;
      guide.pitch = Math.max(-1.1, Math.min(1.1, guide.pitch));
      last = { x: ev.clientX, y: ev.clientY };
      drawCube();
    });
    canvas.addEventListener("pointerup", function () { last = null; });
  }

  /* ---------- boot ---------- */
  function bind() {
    $("btn-start").addEventListener("click", function () {
      mode = "kuma";
      scanIndex = 0;
      scans = [null, null, null, null, null, null];
      showScreen("scan");
      renderScan();
      startSolver();
    });
    $("btn-manual").addEventListener("click", function () {
      reviewCells = [];
      for (var i = 0; i < 54; i++) reviewCells.push({ tile: null, rot: 0, confidence: 0, low: true });
      showScreen("review");
      renderReview();
      startSolver();
    });
    $("btn-shoot").addEventListener("click", captureFrame);
    function loadPhotoFile(file) {
      if (!file) return;
      function drawBitmap(source, width, height) {
        var cv = document.createElement("canvas");
        cv.width = width; cv.height = height;
        cv.getContext("2d").drawImage(source, 0, 0);
        openCrop(cv);
      }
      if (window.createImageBitmap) {
        createImageBitmap(file, { imageOrientation: "from-image", colorSpaceConversion: "none" }).then(function (bitmap) {
          drawBitmap(bitmap, bitmap.width, bitmap.height);
          if (bitmap.close) bitmap.close();
        }).catch(function () {
          loadPhotoImage(file);
        });
        return;
      }
      loadPhotoImage(file);
    }
    function loadPhotoImage(file) {
      var img = new Image();
      img.onload = function () {
        var cv = document.createElement("canvas");
        cv.width = img.width; cv.height = img.height;
        cv.getContext("2d").drawImage(img, 0, 0);
        URL.revokeObjectURL(img.src);
        openCrop(cv);
      };
      img.src = URL.createObjectURL(file);
    }
    function bindPhotoInput(id) {
      $(id).addEventListener("change", function (ev) {
        var file = ev.target.files && ev.target.files[0];
        ev.target.value = "";
        loadPhotoFile(file);
      });
    }
    bindPhotoInput("file-photo");
    bindPhotoInput("file-camera");
    $("btn-crop-back").addEventListener("click", function () {
      showScreen("scan");
      renderScan();
    });
    $("btn-crop-ok").addEventListener("click", confirmCrop);
    $("btn-review-back").addEventListener("click", function () {
      scanIndex = 0;
      solidSamples = [null, null, null, null, null, null];
      pictureReview = null;
      showScreen("scan");
      renderScan();
    });
    $("btn-face-ok").addEventListener("click", confirmPictureFace);
    $("btn-face-redo").addEventListener("click", redoPictureFace);
    $("btn-face-back").addEventListener("click", function () {
      if (!pictureReview || pictureReview.face === 0) return;
      pictureReview.face--;
      renderReview();
    });
    $("btn-solve").addEventListener("click", startSolve);
    $("btn-download-scans").addEventListener("click", downloadScans);
    $("btn-celebrate-close").addEventListener("click", hideCelebration);
    $("btn-picker-rot").addEventListener("click", rotatePicked);
    $("btn-picker-close").addEventListener("click", closePicker);
    $("btn-next").addEventListener("click", function () { stopPlay(); if (guide) guide.playing = false; $("btn-play").textContent = "自動播放"; goNext(); });
    $("btn-prev").addEventListener("click", goPrev);
    $("btn-play").addEventListener("click", togglePlay);
    $("btn-rescan").addEventListener("click", function () {
      stopPlay();
      scanIndex = 0;
      scans = [null, null, null, null, null, null];
      solidSamples = [null, null, null, null, null, null];
      showScreen("scan");
      renderScan();
    });
    $("btn-home").addEventListener("click", function () {
      stopPlay();
      showScreen("mode");
      renderMode();
    });
    $("btn-mode-kuma").addEventListener("click", function () { chooseMode("kuma"); });
    $("btn-mode-solid").addEventListener("click", function () { chooseMode("solid"); });
    $("btn-kuma-modes").addEventListener("click", function () { showScreen("mode"); renderMode(); });
    $("btn-solid-modes").addEventListener("click", function () { showScreen("mode"); renderMode(); });
    $("btn-solid-start").addEventListener("click", function () {
      scanIndex = 0;
      scans = [null, null, null, null, null, null];
      solidSamples = [null, null, null, null, null, null];
      showScreen("scan");
      renderScan();
      startSolver();
    });
    $("btn-solid-manual").addEventListener("click", function () {
      solidCenters = [
        { r: 245, g: 245, b: 245 }, { r: 196, g: 32, b: 42 }, { r: 28, g: 148, b: 72 },
        { r: 244, g: 208, b: 36 }, { r: 236, g: 126, b: 28 }, { r: 36, g: 86, b: 186 }
      ];
      reviewCells = [];
      for (var i = 0; i < 54; i++) reviewCells.push({ face: null, rot: 0, confidence: 0, low: true });
      showScreen("review");
      renderReview();
      startSolver();
    });
    bindCrop();
    bindCubeDrag();
    window.addEventListener("resize", function () {
      if ($("screen-guide").classList.contains("active")) drawCube();
      if ($("screen-crop").classList.contains("active") && cropState) drawCrop();
    });
  }

  function renderMode() {
    var last = null;
    try { last = localStorage.getItem(MODE_KEY); } catch (e) {}
    $("btn-mode-kuma").classList.toggle("last", last === "kuma");
    $("btn-mode-solid").classList.toggle("last", last === "solid");
  }

  function chooseMode(next) {
    mode = next === "solid" ? "solid" : "kuma";
    try { localStorage.setItem(MODE_KEY, mode); } catch (e) {}
    showScreen(mode === "solid" ? "solid-home" : "home");
  }

  function boot() {
    bind();
    renderMode();
    loadImages(function () {
      buildTemplates();
      showScreen("mode");
      startSolver();
    });
  }

  window.KumaDebug = {
    recognizeCanvas: recognizeCanvas,
    pictureResult: function () { return pictureResult; },
    recognizeWarps: function (warps, names) {
      pictureResult = KumaRecognize.recognizeWarps(warps, pictureRefs, names);
      window.KumaPictureResult = pictureResult;
      startPictureReview(warps.map(warpCanvasFromImage));
      showScreen("review");
      renderReview();
      return pictureResult;
    },
    pictureReview: function () {
      return pictureReview && pictureResult ? {
        face: pictureReview.face,
        confirmed: pictureReview.confirmed.slice(),
        locks: pictureReview.locks.slice(),
        pred: pictureResult.pred.map(function (cell) {
          return { label: cell.label, rotation_cw: cell.rotation_cw, artTile: cell.artTile, rot: cell.rot, gap: cell.gap };
        })
      } : null;
    },
    showPictureFace: function (face) {
      if (!pictureReview) return;
      pictureReview.face = face;
      showScreen("review");
      renderReview();
    },
    confirmPictureFace: function () { confirmPictureFace(); },
    redoPictureFace: function () { redoPictureFace(); },
    openPictureCell: function (obs) { openPicturePicker(obs); },
    choosePictureCandidate: function (obs, artTile, rot) {
      choosePictureCandidate(obs, { artTile: artTile, rot: rot });
    },
    corruptPictureCells: function (items) {
      if (!pictureResult || !pictureReview) return;
      items.forEach(function (item) {
        var obs = item.photo * 9 + item.index;
        pictureResult.pred[obs].artTile = item.artTile;
        pictureResult.pred[obs].engineTile = KumaRecognize.ART_TO_ENG[item.artTile];
        pictureResult.pred[obs].tile = pictureResult.pred[obs].engineTile;
        pictureResult.pred[obs].rot = item.rot;
        pictureResult.pred[obs].rotation_cw = item.rot * 90;
        pictureResult.pred[obs].label = item.label;
        pictureReview.locks[obs] = item.lock ? { artTile: item.artTile, rot: item.rot } : null;
      });
      pictureResult.engineCells = KumaRecognize.cellsForEngine(pictureResult);
      reviewCells = pictureResult.engineCells.map(function (cell) {
        return { tile: cell.tile, rot: cell.rot, confidence: cell.confidence, low: cell.low };
      });
      renderReview();
    },
    pictureCandidates: function (obs) {
      return KumaRecognize.legalCandidates(pictureResult.scores, obs, pictureReview.locks, pictureResult.pieces);
    },
    pictureSolvedGuide: function () {
      return !!(guide && guide.moves);
    },
    solveCells: function (cells) { return Kuma.solveCells(cells, window.Cube); },
    cellsFromState: function (st) { return Kuma.cellsFromState(st); },
    solvedCells: function () { return Kuma.cellsFromState(Kuma.solvedState()); },
    scrambleCells: function (n) {
      var st = Kuma.solvedState();
      Kuma.applyAlg(st, Kuma.scrambleAlg(n || 20));
      return Kuma.cellsFromState(st);
    },
    loadCells: function (cells) {
      mode = "kuma";
      reviewCells = cells.map(function (c) { return { tile: c.tile, rot: c.rot, confidence: 1, low: false }; });
      showScreen("review");
      renderReview();
    },
    beginGuideFromCells: function (cells) {
      reviewCells = cells;
      startSolve();
    },
    pictureSolvedNow: function () {
      if (!guide || guide.index < guide.moves.length) return false;
      if (mode !== "solid") return Kuma.pictureSolved(guide.state);
      var fs = Kuma.snapshot(guide.state);
      for (var i = 0; i < 54; i++) if (Math.floor(fs[i].tile / 9) !== Math.floor(i / 9)) return false;
      return true;
    },
    setMode: function (next) { chooseMode(next); },
    currentMode: function () { return mode; },
    loadSolidColors: function (colorStr, centers) {
      mode = "solid";
      solidCenters = centers || solidCenters;
      reviewCells = colorStr.split("").map(function (ch) {
        return { face: Solid.FACES.indexOf(ch), rot: 0, confidence: 1, low: false };
      });
      showScreen("review");
      renderReview();
    },
    classifySolidSamples: function (faceSamples) { return Solid.classifyScan(faceSamples); },
    detectSolidQuad: function (image) { return Solid.detectSolidQuad(image); },
    readSolidPhoto: function (image) { return Solid.readSolidPhoto(image); },
    orientSolidScan: function (faceSamples) { return Solid.orientSolidScan(faceSamples); },
    guideInfo: function () { return guide ? { index: guide.index, total: guide.moves.length, moves: guide.moves.slice(), yaw: guide.yaw, pitch: guide.pitch } : null; },
    setView: function (yaw, pitch) {
      if (!guide) return;
      guide.yaw = yaw;
      guide.pitch = pitch;
      drawCube();
    },
    faceImages: function () { return faceImages; },
    ready: function () { return solverReady && tileCanvases.length === 54; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
