import { spawn } from "child_process";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtureRoot = path.join(root, "tests/fixtures");
const PORT = 9351;
const HTTP = 8771;

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = "";
      res.on("data", (c) => data += c);
      res.on("end", () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on("error", reject);
  });
}

function artTile(label) {
  const [face, pos] = label.split("-");
  return "ABCDEF".indexOf(face) * 9 + ["左上", "上", "右上", "左", "中", "右", "左下", "下", "右下"].indexOf(pos);
}

const server = spawn("python3", ["-m", "http.server", String(HTTP), "--directory", root], { stdio: "ignore" });
const chrome = spawn("google-chrome", [
  "--headless=new", "--disable-gpu", "--user-data-dir=/tmp/chrome-review-test",
  `--remote-debugging-port=${PORT}`, "about:blank"
], { stdio: "ignore" });

async function waitPort() {
  for (let i = 0; i < 50; i++) {
    try { return await getJson(`http://127.0.0.1:${PORT}/json/version`); }
    catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  throw new Error("chrome did not start");
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
        else p.resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => { ws.addEventListener("open", resolve); ws.addEventListener("error", reject); });
  return new CDP(ws);
}

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log("ok  " + name);
  else {
    failed++;
    console.log("FAIL " + name + (detail ? " :: " + detail : ""));
  }
}

try {
  for (let i = 0; i < 40; i++) {
    try {
      await new Promise((resolve, reject) => http.get(`http://127.0.0.1:${HTTP}/index.html`, (res) => { res.resume(); resolve(); }).on("error", reject));
      break;
    } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  const version = await waitPort();
  const browser = await connect(version.webSocketDebuggerUrl);
  const target = await browser.send("Target.createTarget", { url: "about:blank" });
  const list = await getJson(`http://127.0.0.1:${PORT}/json/list`);
  const page = await connect(list.find((t) => t.id === target.targetId).webSocketDebuggerUrl);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Page.navigate", { url: `http://127.0.0.1:${HTTP}/index.html` });
  await new Promise((r) => setTimeout(r, 800));
  await page.send("Runtime.evaluate", { expression: `localStorage.setItem("kid-game-ok","1")` });
  await page.send("Page.reload");
  await new Promise((r) => setTimeout(r, 1500));

  async function evaluate(expression) {
    const res = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, timeout: 180000 });
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
    return res.result.value;
  }

  const helper = `
    async function loadWarps(urls) {
      const warps = [];
      for (const url of urls) {
        const blob = await fetch(url).then(r => r.blob());
        const bmp = await createImageBitmap(blob);
        const cv = document.createElement("canvas");
        cv.width = bmp.width; cv.height = bmp.height;
        cv.getContext("2d").drawImage(bmp, 0, 0);
        warps.push({ width: cv.width, height: cv.height, data: cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data });
      }
      const t0 = Date.now();
      while (!(window.KumaDebug && KumaDebug.ready()) && Date.now() - t0 < 20000) await new Promise(r => setTimeout(r, 50));
      return warps;
    }
    async function waitGuide() {
      const t0 = Date.now();
      while (!document.getElementById("screen-guide").classList.contains("active") && Date.now() - t0 < 20000) await new Promise(r => setTimeout(r, 50));
      const info = KumaDebug.guideInfo();
      return { guide: document.getElementById("screen-guide").classList.contains("active"), moves: info ? info.total : 0 };
    }
  `;

  async function runSet(setName, files, names, predFile, expectMoves) {
    const urls = files.map((f) => `http://127.0.0.1:${HTTP}/tests/fixtures/${setName}/${f}`);
    const truth = JSON.parse(fs.readFileSync(predFile, "utf8"));
    const cells = truth.pred || truth.cells;
    const truthLite = cells.map((c) => ({ label: c.label, rotation_cw: c.rotation_cw, artTile: artTile(c.label), rot: c.rotation_cw / 90 }));

    const correct = await evaluate(`(async () => {
      ${helper}
      const warps = await loadWarps(${JSON.stringify(urls)});
      const rec = KumaDebug.recognizeWarps(warps, ${JSON.stringify(names)});
      const faces = [];
      for (let f = 0; f < 6; f++) {
        KumaDebug.showPictureFace(f);
        faces.push(document.querySelectorAll("#face-cells .face-row").length);
      }
      for (let i = 0; i < 6; i++) document.getElementById("btn-face-ok").click();
      const solved = await waitGuide();
      return { labels: rec.pred.map(c => c.label + "@" + c.rotation_cw), faces, ...solved };
    })()`);
    let match = 0;
    for (let i = 0; i < 54; i++) if (correct.labels[i] === truthLite[i].label + "@" + truthLite[i].rotation_cw) match++;
    check(setName + " review picks", match === 54, match + "/54");
    check(setName + " six faces render", correct.faces.every((n) => n === 9), JSON.stringify(correct.faces));
    check(setName + " six confirms solve", correct.guide && correct.moves === expectMoves, JSON.stringify(correct));

    const corrupt = await evaluate(`(async () => {
      ${helper}
      const truth = ${JSON.stringify(truthLite)};
      const warps = await loadWarps(${JSON.stringify(urls)});
      const rec = KumaDebug.recognizeWarps(warps, ${JSON.stringify(names)});
      const snap = rec.pred.map(c => ({ artTile: c.artTile, rot: c.rot, label: c.label }));
      KumaDebug.corruptPictureCells([
        { photo: 0, index: 0, artTile: snap[0].artTile, rot: (snap[0].rot + 1) % 4, label: snap[0].label },
        { photo: 0, index: 1, artTile: snap[2].artTile, rot: snap[2].rot, label: snap[2].label },
        { photo: 0, index: 2, artTile: snap[1].artTile, rot: snap[1].rot, label: snap[1].label },
        { photo: 1, index: 1, artTile: snap[10].artTile, rot: (snap[10].rot + 1) % 4, label: snap[10].label }
      ]);
      const taps = [];
      for (const obs of [0, 1, 2, 10]) {
        const want = truth[obs];
        const now = KumaDebug.pictureReview().pred[obs];
        if (now.label === want.label && now.rotation_cw === want.rotation_cw) { taps.push(0); continue; }
        KumaDebug.showPictureFace(Math.floor(obs / 9));
        KumaDebug.openPictureCell(obs);
        const btn = document.querySelector('#picker-grid .pick[data-art-tile="' + want.artTile + '"][data-rot="' + want.rot + '"]');
        if (!btn) { taps.push(-1); continue; }
        btn.click();
        taps.push(1);
      }
      const pred = KumaDebug.pictureReview().pred;
      let got = 0;
      for (let i = 0; i < 54; i++) if (pred[i].label === truth[i].label && pred[i].rotation_cw === truth[i].rotation_cw) got++;
      document.getElementById("btn-solve").click();
      const solved = await waitGuide();
      return { match: got, taps, ...solved };
    })()`);
    check(setName + " corrected 54/54", corrupt.match === 54, JSON.stringify(corrupt));
    check(setName + " each error needs at most one tap", corrupt.taps.every((n) => n === 0 || n === 1) && corrupt.taps.some((n) => n === 1), JSON.stringify(corrupt.taps));
    check(setName + " corrected solve", corrupt.guide && corrupt.moves === expectMoves, JSON.stringify(corrupt));
  }

  await runSet("set1", ["face1.png", "face2.png", "face3.png", "face4.png", "face5.png", "face6.png"], ["face1", "face2", "face3", "face4", "face5", "face6"], path.join(fixtureRoot, "set1/pred.json"), 73);
  await runSet("set2", ["s2face1.png", "s2face2.png", "s2face3.png", "s2face4.png", "s2face5.png", "s2face6.png"], ["s2face1", "s2face2", "s2face3", "s2face4", "s2face5", "s2face6"], path.join(fixtureRoot, "set2/pred.json"), 122);
} catch (err) {
  failed++;
  console.log("FAIL review test :: " + (err && err.stack || err));
} finally {
  chrome.kill("SIGKILL");
  server.kill("SIGKILL");
}
if (failed) {
  console.log(failed + " failed");
  process.exit(1);
}
console.log("ALL PASSED");
