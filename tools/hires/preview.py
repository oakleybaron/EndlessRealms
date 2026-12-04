import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from figs import *
def mix(a,b,t): return tuple(round(a[i]+(b[i]-a[i])*t) for i in range(3))
def hexc(h): return ((h>>16)&255,(h>>8)&255,h&255)
def sh(c,k): return mix(c,hexc(0xfff3d0),min(.6,k)) if k>=0 else mix(c,hexc(0x1b2346),min(.8,-k))
def ramp(c): c=hexc(c); return [sh(c,-.46),sh(c,-.22),c,sh(c,.2),sh(c,.4)]
LOOK={'hair':0x5a3a22,'skin':0xd9a878,'tunic':0x6a7a3a,'legs':0x5a4a3a,'belt':0x6e4a2c,'buckle':0xc8a24a,'shoe':0x33261a,'eye':0x2a2024}
def render(m, look=LOOK, S=6):
    H=len(m); W=len(m[0]); im=Image.new('RGBA',(W,H),(0,0,0,0)); px=im.load()
    for y,row in enumerate(m):
        for x,ch in enumerate(row):
            if ch=='.': continue
            mat,t=MAT[ch]; col=hexc(look[mat]) if mat in('eye','buckle') else ramp(look[mat])[t]; px[x,y]=col+(255,)
    # sel-out: clear pixels right of / below the figure take its colour darkened
    src=im.copy(); sp=src.load()
    for y in range(H):
        for x in range(W):
            if sp[x,y][3]: continue
            n=sp[x-1,y] if x>0 and sp[x-1,y][3] else (sp[x,y-1] if y>0 and sp[x,y-1][3] else None)
            if n: px[x,y]=mix(n[:3],hexc(0x14182a),.62)+(255,)
    return im
if __name__=='__main__':
    bg=Image.new('RGBA',(24*6+40,48*6+20),(122,150,92,255)); im=render(FRONT).resize((24*6,48*6),Image.NEAREST); bg.alpha_composite(im,(20,10)); bg.save('front.png')
