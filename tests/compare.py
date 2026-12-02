import sys,os,json
from PIL import Image, ImageChops
A,B=sys.argv[1],sys.argv[2];ok=True
fa=json.load(open(f"{A}/fingerprints.json"));fb=json.load(open(f"{B}/fingerprints.json"))
if fa!=fb:
    ok=False
    for k in fa:
        if fa[k]!=fb.get(k):print("FINGERPRINT DIFF",k,{kk:(fa[k][kk],fb[k].get(kk)) for kk in fa[k] if fa[k][kk]!=fb[k].get(kk)} if isinstance(fa[k],dict) else (fa[k],fb.get(k)))
else: print("fingerprints identical")
for f in sorted(os.listdir(A)):
    if not f.endswith(".png"):continue
    a=Image.open(f"{A}/{f}").convert("RGB");bb=Image.open(f"{B}/{f}").convert("RGB")
    if a.size!=bb.size:print(f,"SIZE",a.size,bb.size);ok=False;continue
    d=ImageChops.difference(a,bb).convert("L");n=sum(1 for v in d.get_flattened_data() if v>0)
    print(f"{f:28s} differing px: {n} ({100*n/(a.size[0]*a.size[1]):.3f}%)")
    if n:ok=False;d.point(lambda v:255 if v else 0).save(f"{B}/diff_{f}")
print("MATCH" if ok else "MISMATCH"); sys.exit(0 if ok else 1)
