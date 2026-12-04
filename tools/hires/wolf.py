# the wolf at twice the size (44×24), drawn: a profile for back and belly, shaded by the rules, a saddle of darker
# fur along the back, a pale belly and throat, fur tufts on the belly and ruff, legs in a trot, a bushy tail
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from preview import hexc, sh, mix
from PIL import Image
def ramp(c): c=hexc(c); return [sh(c,-.46),sh(c,-.22),c,sh(c,.2),sh(c,.4)]
SAD, FUR, PALE = ramp(0x4e4840), ramp(0x7a7266), ramp(0xb4ab98)
NOSE, EYE = hexc(0x2a2622), hexc(0xe0c040)
W, H = 44, 24
def lerp(pts, x):
    for (x0,y0),(x1,y1) in zip(pts, pts[1:]):
        if x0 <= x <= x1: return y0 + (y1-y0)*(x-x0)/max(1,x1-x0)
    return None
def wolf(frame=0, pose=0):
    px = {}
    put = lambda x,y,c: px.__setitem__((x,y),c) if 0<=x<W and 0<=y<H else None
    dy = 1 if pose==1 else 0  # crouched: a pixel lower
    top = [(7,7),(16,6),(25,5),(33,5)]; bot = [(7,14),(13,15),(18,13),(23,14),(28,16),(33,13)]
    # legs first (behind the body): far legs in shadow
    def leg(x0, y0, path, ramp_, lit=True):
        # path: list of (dx, rows) segments; draws a 3-px leg narrowing to 2, lit on its left
        x, y = x0, y0
        for dx, n in path:
            for _ in range(n):
                w = 3 if y < 18 else 2
                for i in range(w): put(x+i, y+dy, ramp_[3 if (i==0 and lit) else 1 if i==w-1 else 2])
                y += 1
            x += dx
        put(x-1, y-1+dy, ramp_[1]); put(x, y-1+dy, ramp_[2]); put(x+1, y-1+dy, ramp_[1]) # the paw
    far = [FUR[1], FUR[1], FUR[0], FUR[1], FUR[1]]; near = FUR
    if frame == 0:
        leg(26, 14, [(-1,4),(-1,4),(0,2)], far, False)    # far foreleg, back
        leg(14, 13, [(1,4),(1,4),(0,2)], far, False)      # far hind leg, forward
        leg(29, 14, [(1,4),(1,3),(0,3)], near)            # near foreleg, reaching
        leg(9, 13, [(0,3),(-1,3),(1,2),(1,2)], near)      # near hind leg, pushing off
    else:
        leg(27, 14, [(0,4),(0,4),(0,2)], far, False); leg(13, 13, [(0,4),(0,4),(0,2)], far, False)
        leg(29, 14, [(0,4),(0,4),(0,2)], near); leg(10, 13, [(0,3),(0,3),(0,2),(0,2)], near)
    # tail: bushy, drooping back from the rump
    for i,(x,y) in enumerate([(7,7),(6,8),(5,9),(4,10),(3,11),(2,12),(1,13)]):
        for j in range(-1, 2+(i<4)):
            c = FUR[3] if j==-1 else FUR[1] if j>=1 else FUR[2]
            if i>=5: c = SAD[1] if j<1 else SAD[0]
            put(x, y+j+dy, c)
    # body: columns between the back line and the belly line
    for x in range(8, 33):
        t, b = round(lerp(top, x)), round(lerp(bot, x))
        for y in range(t, b+1):
            d = y - t
            if x < 27 and d == 0: c = SAD[3] if x < 20 else SAD[2]
            elif x < 27 and d == 1: c = SAD[2]
            elif x < 26 and d == 2: c = SAD[1]
            elif y == b: c = PALE[1] if 17 < x < 31 else FUR[1]
            elif y == b-1 and 16 < x < 31: c = PALE[2]
            elif x <= 9: c = FUR[3]                       # the rump, toward the light
            elif x >= 27 and d <= 3: c = FUR[3] if d < 2 else FUR[2]  # the ruff, lit
            else: c = FUR[2]
            put(x, y+dy, c)
        # tufts hanging from the belly and the ruff, every third column
        if (x % 3 == 0) and 14 < x < 32: put(x, b+1+dy, PALE[1] if x > 17 else FUR[1])
    # a fold of shadow behind the shoulder and in front of the haunch
    for y in range(9, 13): put(25, y+dy, FUR[1])
    for y in range(9, 13): put(12, y+dy, FUR[1])
    # head (facing right): skull, muzzle, ears, eye, nose
    hx = 1 if pose == 2 else 0
    seg = lambda x, y, s, M: [put(x+hx+i, y+dy*2, M[ch]) for i, ch in enumerate(s) if ch != '.']
    M = {'K':SAD[3],'k':SAD[2],'d':SAD[1],'D':SAD[0],'V':FUR[4],'U':FUR[3],'u':FUR[2],'a':FUR[1],'A':FUR[0],
         'w':PALE[3],'C':PALE[2],'c':PALE[1],'n':NOSE,'e':EYE}
    for y, x, s in [(1,33,"d"),(1,36,"K"),(2,32,"dd"),(2,35,"KKd"),(3,32,"dk"),(3,35,"KcD"),
                    (4,31,"kkkKKkd"),(5,30,"UkkkKKkkd"),(6,30,"UUuuuAedd"),(7,30,"VUuuuuuaUUuuun"),
                    (8,30,"UuuuuuuaCCCuan"),(9,31,"uuuuuaCCcAAA"),(10,31,"auuuCCcc"),(11,31,"CCcc")]:
        seg(x, y, s, M)
    im = Image.new('RGBA', (W, H), (0,0,0,0)); p = im.load()
    for (x,y),c in px.items(): p[x,y] = c+(255,)
    return im
