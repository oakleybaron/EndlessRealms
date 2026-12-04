import sys, os, json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
from up import scale2x, reshade, selout, strip_outline
from preview import render
from figs import FRONT, SIDE
from wolf import wolf
cur=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../out/hires/cur.json')))
def img(d):
    im=Image.new('RGBA',(d['w'],d['h']),(0,0,0,0)); p=im.load()
    for i,v in enumerate(d['px']):
        if v: p[i%d['w'],i//d['w']]=(v&255,(v>>8)&255,(v>>16)&255,255)
    return im
def auto(im, outlined=False):
    b=strip_outline(im) if outlined else im
    return selout(reshade(scale2x(b),fixed=((224,192,64),(42,38,34),(74,48,32))))
out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../out/hires/'); os.makedirs(out,exist_ok=True)
sets={
 'vil-front':(img(cur['front']),auto(img(cur['front'])),render(FRONT)),
 'vil-side':(img(cur['side']),auto(img(cur['side'])),render(SIDE)),
 'wolf-0':(img(cur['wolf0']),auto(img(cur['wolf0']),True),selout(wolf(0))),
 'wolf-1':(img(cur['wolf1']),auto(img(cur['wolf1']),True),selout(wolf(1))),
}
for k,(a,b,c) in sets.items():
    a.save(out+f'hr-{k}-now.png'); b.save(out+f'hr-{k}-auto.png'); c.save(out+f'hr-{k}-drawn.png')
# on screen at a fighting distance (tablet: about 370 screen pixels of focal length): how big each sprite pixel is drawn
def at(im, units_h, d, f=369, k=2):
    h=round(f*units_h/d); w=round(im.width*h/im.height)
    return im.resize((w,h),Image.NEAREST).resize((w*k,h*k),Image.NEAREST)
for k,(a,c,hh,d) in {'wolf':(img(cur['wolf0']),selout(wolf(0)),.95,3.5),'vil':(img(cur['front']),render(FRONT),1.75,7)}.items():
    A=at(a,hh,d); C=at(c,hh,d)
    A.save(out+f'hr-near-{k}-now.png'); C.save(out+f'hr-near-{k}-drawn.png'); print(k, A.size, C.size)
