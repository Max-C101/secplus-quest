#!/usr/bin/env python3
"""Inline styles.css, content.js and app.js into one self-contained index.html.

Writes the result to the Android app's assets (and to dist/ for the web version).
Run from anywhere: python3 web/build.py
"""
import pathlib

here = pathlib.Path(__file__).resolve().parent
tpl = (here / "index.src.html").read_text(encoding="utf-8")
out = (tpl.replace("/*STYLES*/", (here / "styles.css").read_text(encoding="utf-8"))
          .replace("/*CONTENT*/", (here / "content.js").read_text(encoding="utf-8"))
          .replace("/*APP*/", (here / "app.js").read_text(encoding="utf-8")))
assert "</script" not in out.split("<script>", 1)[1].rsplit("</script>", 1)[0], "stray </script> inside inline JS"
targets = [here.parent / "android/app/src/main/assets/index.html", here / "dist/index.html"]
for t in targets:
    t.parent.mkdir(parents=True, exist_ok=True)
    t.write_text(out, encoding="utf-8")
print(f"built {len(out):,} bytes -> " + ", ".join(str(t.relative_to(here.parent)) for t in targets))
