import pathlib

root = pathlib.Path(__file__).resolve().parent.parent
src = root / "ace_src"
tpl = (src / "template.html").read_text(encoding="utf-8")
parts = ["data.js", "audio.js", "models.js", "cutscene.js", "engine.js"]
bundle = "\n\n".join((src / f).read_text(encoding="utf-8") for f in parts)
out = tpl.replace("/*BUNDLE*/", bundle)
(root / "ace.html").write_text(out, encoding="utf-8")
print(f"Built ace.html ({len(out)} bytes) from {len(parts)} modules.")
