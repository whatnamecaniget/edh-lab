# Light masks for the carved plate, cut from the painting itself (C4-2), so they sit exactly on what the site shows.
# Usage (system Python, Pillow + numpy): carve_masks.py <static/proto dir>
#   wm-carve.webp       R = floor of the E, D, H strokes   G = side rune grooves   B = small runes inside the strokes
#   wm-carve-soft.webp  R, G = blurred floors and grooves (light spilling on the stone)   B = flicker phase per small rune
import sys, math
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
DST = sys.argv[1].rstrip('/') + '/'
BOX = (990, 320, 1760, 620)          # C4-2 pixels; wordmark.ts samples the masks in this frame
S = 2                                # mask pixels per C4-2 pixel (all coordinates below are mask pixels)
W, H = (BOX[2] - BOX[0])*S, (BOX[3] - BOX[1])*S
src = Image.open('D:/Claude/edh-lab-art/C/C4-2.png').convert('RGB').crop(BOX).resize((W, H), Image.LANCZOS)
lum = np.asarray(src.convert('L').filter(ImageFilter.GaussianBlur(1.6))).astype(float)

def components(mask):
    seen = np.zeros(mask.shape, bool)
    for y, x in zip(*np.nonzero(mask)):
        if seen[y, x]: continue
        q = deque([(y, x)]); seen[y, x] = True; pts = []
        while q:
            cy, cx = q.popleft(); pts.append((cy, cx))
            for ny, nx in ((cy+1, cx), (cy-1, cx), (cy, cx+1), (cy, cx-1)):
                if 0 <= ny < mask.shape[0] and 0 <= nx < mask.shape[1] and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True; q.append((ny, nx))
        yield pts

def dark(rect, limit, min_area, biggest=False):
    x0, y0, x1, y1 = rect; sub = lum[y0:y1, x0:x1] < limit
    found = [p for p in components(sub) if len(p) >= min_area]
    if biggest and found: found = [max(found, key=len)]
    out = np.zeros((H, W), np.uint8)
    for p in found:
        for y, x in p: out[y + y0, x + x0] = 255
    return out

def clean(a):       # close grain speckle, keep the outline
    return Image.fromarray(a).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))

FLOOR_LIMIT, GROOVE_LIMIT = 98, 92
floor = np.zeros((H, W), np.uint8)
for rect in ((296, 128, 556, 466), (580, 128, 896, 466), (926, 128, 1246, 466)):      # E, D, H
    floor |= dark(rect, FLOOR_LIMIT, 900, biggest=True)
side = np.zeros((H, W), np.uint8)
for rect in ((84, 84, 192, 514), (1354, 92, 1460, 518)):
    side |= dark(rect, GROOVE_LIMIT, 160)
# the panels are shaded towards their ends: a groove also has to be darker than the stone right around it
local = np.asarray(Image.fromarray(lum.astype(np.uint8)).filter(ImageFilter.GaussianBlur(18))).astype(float)
side[lum > local - 20] = 0
floor, side = clean(floor), clean(side)

# ---- small Elder Futhark runes along the middle of each stroke ----
R = {'f': [[(.25,0),(.25,1)], [(.25,.35),(.8,0)], [(.25,.65),(.8,.3)]], 'u': [[(.2,1),(.2,0),(.8,.35),(.8,1)]],
     'th': [[(.3,0),(.3,1)], [(.3,.25),(.8,.5),(.3,.75)]], 'a': [[(.3,0),(.3,1)], [(.3,0),(.8,.3)], [(.3,.3),(.8,.6)]],
     'r': [[(.25,1),(.25,0),(.75,.25),(.25,.5),(.75,1)]], 'k': [[(.75,.1),(.25,.5),(.75,.9)]], 'g': [[(.15,.1),(.85,.9)], [(.85,.1),(.15,.9)]],
     'h': [[(.2,0),(.2,1)], [(.8,0),(.8,1)], [(.2,.35),(.8,.65)]], 'z': [[(.5,0),(.5,1)], [(.15,.05),(.5,.45),(.85,.05)]],
     's': [[(.75,0),(.25,.33),(.75,.66),(.25,1)]], 't': [[(.5,0),(.5,1)], [(.15,.35),(.5,0),(.85,.35)]],
     'm': [[(.2,1),(.2,0),(.8,.45)], [(.8,1),(.8,0),(.2,.45)]], 'o': [[(.15,1),(.8,.4),(.5,.05),(.2,.4),(.85,1)]]}
# centre lines: (points, rune height)
PATHS = [
    ([(366,176),(366,424)], 48), ([(414,163),(502,163)], 28), ([(414,297),(468,297)], 28), ([(414,437),(510,437)], 28),
    ([(641,176),(641,424)], 48), ([(690,163),(762,170),(812,205),(842,262),(848,320),(826,385),(780,425),(716,438),(684,438)], 38),
    ([(985,176),(985,424)], 48), ([(1182,176),(1182,424)], 48), ([(1036,297),(1134,297)], 28),
]
order = ['f','u','th','a','r','k','g','h','z','s','t','m','o']
runes = Image.new('L', (W, H), 0); phase = Image.new('L', (W, H), 0)
rd, pd = ImageDraw.Draw(runes), ImageDraw.Draw(phase)
rng = np.random.default_rng(7); n = 0
for pts, h in PATHS:
    pts = np.array(pts, float); seg = np.hypot(*np.diff(pts, axis=0).T); s = np.r_[0, np.cumsum(seg)]
    count = max(1, int((s[-1] + 0.3*h)//(1.4*h)))
    for i in range(count):
        t = s[-1]*(i + 0.5)/count
        c = np.array([np.interp(t, s, pts[:, 0]), np.interp(t, s, pts[:, 1])])
        j = min(len(seg) - 1, int(np.searchsorted(s, t, 'right')) - 1)
        d = (pts[j+1] - pts[j])/seg[j]
        a = math.atan2(d[1], d[0]) - math.pi/2           # a rune's "down" runs along the stroke
        if abs(d[0]) > abs(d[1]) and h == 28: a = 0.0    # short arms and bars: upright
        ca, sa = math.cos(a), math.sin(a); w = 0.62*h
        for line in R[order[(n*5) % len(order)]]:
            q = [(c[0] + (x - .5)*w*ca - (y - .5)*h*sa, c[1] + (x - .5)*w*sa + (y - .5)*h*ca) for x, y in line]
            rd.line(q, fill=255, width=6 if h > 30 else 5, joint='curve')
        pd.ellipse((c[0] - h*.75, c[1] - h*.75, c[0] + h*.75, c[1] + h*.75), fill=int(rng.integers(10, 250)))
        n += 1
runes = Image.fromarray(np.minimum(np.asarray(runes), np.asarray(floor)))     # never outside the carving

soft = [m.filter(ImageFilter.GaussianBlur(16)) for m in (floor, side)]
Image.merge('RGB', (floor, side, runes)).save(DST + 'wm-carve.webp', 'WEBP', lossless=True, method=6)
Image.merge('RGB', (soft[0], soft[1], phase)).save(DST + 'wm-carve-soft.webp', 'WEBP', lossless=True, method=6)

# check picture: floors red, grooves green, runes white over the painting
base = np.asarray(src).astype(float)
f, g, r = (np.asarray(m).astype(float)[..., None]/255 for m in (floor, side, runes))
v = base*(1 - .55*f) + .55*f*np.array([255, 40, 40]); v = v*(1 - .65*g) + .65*g*np.array([40, 255, 60]); v = v*(1 - r) + r*255
Image.fromarray(v.astype(np.uint8)).save('D:/Claude/edh-lab-art/blender/web/carve_check.png')
print('runes', n, 'floor px', int((np.asarray(floor) > 0).sum()), 'groove px', int((np.asarray(side) > 0).sum()))
