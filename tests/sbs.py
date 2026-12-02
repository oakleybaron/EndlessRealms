"""Side-by-side contact sheet: python3 tests/sbs.py <dirA> <dirB> <out.png> [names...] (A left, B right)."""
import sys, os
from PIL import Image
A, B, OUT = sys.argv[1:4]; names = sys.argv[4:] or sorted(f[:-4] for f in os.listdir(A) if f.endswith('.png'))
rows = []
for n in names:
    a = Image.open(f"{A}/{n}.png").convert("RGB"); b = Image.open(f"{B}/{n}.png").convert("RGB")
    w, h = a.size; s = 560 / w; a = a.resize((560, int(h * s))); b = b.resize((560, int(h * s)))
    r = Image.new("RGB", (1124, a.size[1]), (255, 255, 255)); r.paste(a, (0, 0)); r.paste(b, (564, 0)); rows.append(r)
sheet = Image.new("RGB", (1124, sum(r.size[1] + 4 for r in rows)), (255, 255, 255)); y = 0
for r in rows: sheet.paste(r, (0, y)); y += r.size[1] + 4
sheet.save(OUT)
