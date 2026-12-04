import os
# a hi-res pass: Scale2x the sprite, then shade it by the rules: each colour's own five-step hue-shifted ramp,
# the edges facing the light (upper left) a step lighter, those away from it a step darker (rim light, codixel),
# then sel-out. Returns an RGBA image twice the size.
import json, base64, io, sys, math
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from preview import mix, hexc, sh
def ramp(c): return [sh(c,-.46),sh(c,-.22),c,sh(c,.2),sh(c,.4)]
def scale2x(im):
    W,H=im.size; p=im.load(); out=Image.new('RGBA',(W*2,H*2),(0,0,0,0)); q=out.load()
    g=lambda x,y: p[x,y] if 0<=x<W and 0<=y<H else (0,0,0,0)
    for y in range(H):
        for x in range(W):
            P=g(x,y);A=g(x,y-1);B=g(x+1,y);C=g(x-1,y);D=g(x,y+1)
            e0=e1=e2=e3=P
            if C==A and C!=D and A!=B: e0=A
            if A==B and A!=C and B!=D: e1=B
            if D==C and D!=B and C!=A: e2=C
            if B==D and B!=A and D!=C: e3=D
            q[2*x,2*y]=e0;q[2*x+1,2*y]=e1;q[2*x,2*y+1]=e2;q[2*x+1,2*y+1]=e3
    return out
def reshade(im, fixed=()):
    W,H=im.size; p=im.load(); out=im.copy(); q=out.load()
    op=lambda x,y: 0<=x<W and 0<=y<H and p[x,y][3]>0
    for y in range(H):
        for x in range(W):
            if not op(x,y): continue
            c=p[x,y][:3]
            if c in fixed: continue
            # light from the upper left: a clear (or other-coloured) neighbour up/left = lit edge; down/right = shadow edge
            same=lambda X,Y: op(X,Y) and p[X,Y][:3]==c
            lit=(not op(x-1,y))+(not op(x,y-1))+.5*(not op(x-1,y-1))
            dark=(not op(x+1,y))+(not op(x,y+1))+.5*(not op(x+1,y+1))
            inner_lit=(op(x,y-1) and not same(x,y-1))  # a colour change above: a softer lit edge
            R=ramp(c); t=2
            if lit>=1: t=3 if lit<2 else 4
            elif dark>=1: t=1
            elif inner_lit: t=3
            q[x,y]=R[t]+(255,)
    return out
def selout(im):
    W,H=im.size; out=im.copy(); p=im.load(); q=out.load()
    for y in range(H):
        for x in range(W):
            if p[x,y][3]: continue
            n=p[x-1,y] if x>0 and p[x-1,y][3] else (p[x,y-1] if y>0 and p[x,y-1][3] else None)
            if n: q[x,y]=mix(n[:3],hexc(0x14182a),.62)+(255,)
    return out
def strip_outline(im):  # drop an existing all-round outline (the wolves' outlineIn): very dark edge pixels
    W,H=im.size; p=im.load(); out=im.copy(); q=out.load()
    for y in range(H):
        for x in range(W):
            c=p[x,y]
            if c[3] and sum(c[:3])<130 and any(not(0<=x+dx<W and 0<=y+dy<H) or not p[x+dx,y+dy][3] for dx,dy in((1,0),(-1,0),(0,1),(0,-1))): q[x,y]=(0,0,0,0)
    return out
