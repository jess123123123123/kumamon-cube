#!/usr/bin/env python3
"""Bundle the standalone index.html."""
import base64
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
faces = {}
refs = {}
for art in "ABCDEF":
    raw = (root / "assets" / f"{art}.jpg").read_bytes()
    faces[art] = "data:image/jpeg;base64," + base64.b64encode(raw).decode("ascii")
    ref = (root / "assets" / "recognize" / f"reference_{art}.png").read_bytes()
    refs[art] = "data:image/png;base64," + base64.b64encode(ref).decode("ascii")

html = (root / "src" / "template.html").read_text()
html = html.replace("__KUMA_FACES__", json.dumps(faces))
html = html.replace("__KUMA_REFS__", json.dumps(refs))
html = html.replace("__CUBEJS__", (root / "vendor" / "cube.js").read_text())
html = html.replace("__SOLVEJS__", (root / "vendor" / "solve.js").read_text())
html = html.replace("__ENGINE__", (root / "src" / "engine.js").read_text())
html = html.replace("__SOLID__", (root / "src" / "solid.js").read_text())
html = html.replace("__RECOGNIZE__", (root / "src" / "recognize.js").read_text())
html = html.replace("__UI__", (root / "src" / "ui.js").read_text())
(root / "index.html").write_text(html)
print("wrote", root / "index.html", "bytes", (root / "index.html").stat().st_size)
