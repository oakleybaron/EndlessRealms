# assembles 24-wide (or W-wide) rows from (x, text) segments and checks widths; prints TS array literal
import sys, json
def rows(W, spec, H):
    out=[]
    for y in range(H):
        r=['.']*W
        for x,t in spec.get(y,[]):
            for i,ch in enumerate(t):
                assert 0<=x+i<W, (y,x,t)
                r[x+i]=ch
        out.append(''.join(r))
    return out
