
import numpy as np, base64, io
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
art='D:/Claude/edh-lab-art'
c=Image.open(art+'/C/C4-2.png').convert('RGB')
dm=Image.open(art+'/blender/assets2/depth.png').convert('L')
cd=Image.open(art+'/blender/views/closeD.png').convert('RGB')
def b64(im,q=88):
    bio=io.BytesIO(); im.save(bio,'JPEG',quality=q); return 'data:image/jpeg;base64,'+base64.b64encode(bio.getvalue()).decode()
MMPX=6070/((2360-290)*2752/2576)   # mm per C4-2 px
K=2.4            # drawing px per mm
X0=90; U0=-300; U1=150; Y0=470
X=lambda u: X0+(u-U0)*K
Y=lambda z: Y0-z*K
YOUT=1111        # C4-2 row of the bevel outer edge at x=2380
r0=int(round(YOUT+U0/MMPX)); r1=int(round(YOUT+U1/MMPX))
strip=c.crop((2368,r0,2392,r1)).transpose(Image.TRANSPOSE)
SW=(U1-U0)*K; SH=24*MMPX*K
strip_big=strip.resize((int(SW),int(SH)),Image.LANCZOS)
D=np.asarray(dm).astype(float)/255
prof=D[2*r0:2*r1,2*2368:2*2392].mean(axis=1)
dthumb=c.crop((2190,590,2540,1180))
cdt=cd.resize((460,int(460*cd.size[1]/cd.size[0])),Image.LANCZOS)

# ---- section geometry (mm). u: 0 = stroke outline (outer edge of bevel), + = outward. z: 0 = slab front
W=224; WALL=70; CREST=108; FACE=120; BEV=30; LIP=6
def bevel(side):   # points from wall top inward to face edge; side=+1 outer (u=0), -1 inner (u=-W)
    pts=[(0,WALL),(-0.8,80),(-3,89),(-7,96),(-12,101),(-19,105),(-28,CREST),(-BEV,CREST-0.5),(-BEV,CREST+6),(-BEV-LIP,FACE)]
    return pts if side>0 else [(-W-u,z) for u,z in pts]
face=[]
u=-BEV-LIP
dents=[(-60,22,2.2),(-96,30,2.6),(-140,26,2.0),(-170,18,1.8)]
facepts=[(-BEV-LIP,FACE)]
for cu,w,dp in dents:
    facepts+= [(cu+w/2,FACE),(cu+w/4,FACE-dp*0.8),(cu,FACE-dp),(cu-w/4,FACE-dp*0.8),(cu-w/2,FACE)]
facepts.append((-W+BEV+LIP,FACE))
P=lambda pts: ' '.join('%.1f,%.1f'%(X(u),Y(z)) for u,z in pts)
bo=bevel(1); bi=bevel(-1)
slab=[(U0,0),(85,0),(96,-8),(108,-27),(121,-41),(125,-66),(120,-88),(126,-112),(110,-106),(90,-116),(60,-104),(20,-114),(-30,-105),(-90,-115),(-150,-104),(-210,-114),(-260,-105),(U0,-112)]
bronze=[(0,-4),(0,WALL),(-W,WALL),(-W,-4)]
orange=bo[:7]+[(-BEV,CREST)]+[(-W+BEV,CREST)]+bi[:7][::-1]
plate=[(-BEV,CREST-0.5),(-BEV,CREST+6)]+facepts+[(-W+BEV,CREST+6),(-W+BEV,CREST-0.5)]
s=[]
A=s.append
TW=1880; TH=1180
A(f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {TW} {TH}" width="{TW}" height="{TH}" font-family="Segoe UI, system-ui, sans-serif">')
A('''<defs>
<linearGradient id="gface" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3cf78"/><stop offset="1" stop-color="#c9953f"/></linearGradient>
<linearGradient id="gor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb347"/><stop offset="1" stop-color="#d96a1c"/></linearGradient>
<linearGradient id="gbr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a3414"/><stop offset="1" stop-color="#4a1d0b"/></linearGradient>
<linearGradient id="gst" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3945"/><stop offset="1" stop-color="#24232b"/></linearGradient>
<marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#b9b2a6"/></marker>
<marker id="ary" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#ffd27a"/></marker>
</defs>''')
A(f'<rect width="{TW}" height="{TH}" fill="#15120f"/>')
A('<text x="90" y="52" fill="#f3e9d6" font-size="27" font-weight="600">Layer cross-section of the D: proposal for approval</text>')
A('<text x="90" y="80" fill="#b9b2a6" font-size="15">Cut B-B through the bottom stroke of the D, looking along the stroke. Heights in mm above the slab front, at the size where the whole wordmark is 6.07 m wide (1 px of C4-2 = 2.75 mm).</text>')
# viewer + light
A(f'<text x="{X(-112)}" y="106" fill="#8f897e" font-size="13" text-anchor="middle">viewer / camera is up here, looking down at the face</text>')
A(f'<line x1="{X(-292)}" y1="100" x2="{X(-240)}" y2="{Y(FACE)-14}" stroke="#ffd27a" stroke-width="2" marker-end="url(#ary)"/><text x="{X(-298)}" y="96" fill="#ffd27a" font-size="13">key light</text>')
# slab
A(f'<polygon points="{P(slab)}" fill="url(#gst)" stroke="#5d5a6b" stroke-width="1.2"/>')
A(f'<polyline points="{P(slab[1:5])}" fill="none" stroke="#a9a7bd" stroke-width="2.5"/>')
# letter
A(f'<polygon points="{P(bronze)}" fill="url(#gbr)" stroke="#2a1006" stroke-width="1"/>')
A(f'<polygon points="{P(orange)}" fill="url(#gor)" stroke="#8a3d0c" stroke-width="1"/>')
A(f'<polyline points="{P(bo[2:6])}" fill="none" stroke="#ffe08a" stroke-width="3" stroke-linecap="round"/>')
A(f'<polyline points="{P(bi[2:6])}" fill="none" stroke="#ffe08a" stroke-width="3" stroke-linecap="round"/>')
A(f'<polygon points="{P(plate)}" fill="url(#gface)" stroke="#7a5a1e" stroke-width="1"/>')
A(f'<polyline points="{P(bo[8:10])}" fill="none" stroke="#fff3c9" stroke-width="2.5"/>')
A(f'<polyline points="{P(bi[8:10])}" fill="none" stroke="#fff3c9" stroke-width="2.5"/>')
# slab break label
A(f'<text x="{X(-112)}" y="{Y(-60)}" fill="#8e8b9c" font-size="14" text-anchor="middle">slate slab (shortened here: 240 mm deep in total)</text>')
# callout numbers
def num(n,x,y,r=13):
    A(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r}" fill="#15120f" stroke="#f3e9d6" stroke-width="1.5"/><text x="{x:.0f}" y="{y+5:.0f}" fill="#f3e9d6" font-size="14" font-weight="600" text-anchor="middle">{n}</text>')
def lead(x1,y1,x2,y2): A(f'<line x1="{x1:.0f}" y1="{y1:.0f}" x2="{x2:.0f}" y2="{y2:.0f}" stroke="#f3e9d6" stroke-width="1" opacity=".7"/>')
lead(X(-112),Y(FACE)-36,X(-112),Y(FACE)-3); num(1,X(-112),Y(FACE)-48)
lead(X(-22),Y(FACE)-36,X(-33),Y(FACE-4)); num(2,X(-18),Y(FACE)-48)
lead(X(26),Y(CREST)-10,X(-9),Y(99)); num(3,X(36),Y(CREST)-16)
lead(X(26),Y(38),X(0),Y(38)); num(4,X(38),Y(38))
lead(X(50),Y(0)-26,X(50),Y(0)-1); num(5,X(50),Y(0)-38)
lead(X(128),Y(-8),X(104),Y(-20)); num(6,X(139),Y(-4))
lead(X(141),Y(-78),X(124),Y(-78)); num(7,X(153),Y(-78))
# height chain (right)
hx=X(150)+70
for z,lab in ((FACE,'120  face'),(CREST,'108  bevel top'),(WALL,'70  wall top'),(0,'0  slab front')):
    A(f'<line x1="{X(-W-10)}" y1="{Y(z)}" x2="{hx+8}" y2="{Y(z)}" stroke="#b9b2a6" stroke-width=".8" stroke-dasharray="3 5" opacity=".55"/>')
    A(f'<text x="{hx+14}" y="{Y(z)+5}" fill="#f3e9d6" font-size="14">{lab}</text>')
A(f'<line x1="{hx}" y1="{Y(0)}" x2="{hx}" y2="{Y(FACE)}" stroke="#b9b2a6" stroke-width="1.2" marker-start="url(#ar)" marker-end="url(#ar)"/>')
A(f'<text x="{hx+14}" y="{Y(-100)}" fill="#f3e9d6" font-size="14">-240  slab back</text>')
A(f'<line x1="{hx}" y1="{Y(0)+4}" x2="{hx}" y2="{Y(-110)}" stroke="#b9b2a6" stroke-width="1.2" stroke-dasharray="6 4" marker-end="url(#ar)"/>')
# width chain (below)
cy=Y(-112)+34
segs=[(-W,-W+BEV,'bevel 30'),(-W+BEV+LIP,-BEV-LIP,'face 152'),(-BEV,0,'bevel 30'),(0,85,'stone 85'),(85,125,'chisel 40')]
for a,b,lab in segs:
    A(f'<line x1="{X(a)+2}" y1="{cy}" x2="{X(b)-2}" y2="{cy}" stroke="#b9b2a6" stroke-width="1.2" marker-start="url(#ar)" marker-end="url(#ar)"/>')
    A(f'<text x="{(X(a)+X(b))/2}" y="{cy+19}" fill="#f3e9d6" font-size="13.5" text-anchor="middle">{lab}</text>')
A(f'<text x="{X(-W+BEV+LIP/2)}" y="{cy-8}" fill="#b9b2a6" font-size="12" text-anchor="middle">lip 6</text><text x="{X(-BEV-LIP/2)}" y="{cy-8}" fill="#b9b2a6" font-size="12" text-anchor="middle">lip 6</text>')
A(f'<text x="{X(-W/2)}" y="{cy+42}" fill="#b9b2a6" font-size="13" text-anchor="middle">stroke 224 mm = your SVG outline (outer edge of the bevel)</text>')
# strip
sy=cy+78
A(f'<text x="{X0}" y="{sy-10}" fill="#b9b2a6" font-size="14">The same cut in C4-2, same scale (rotated: outward is to the right). The wall shows here only because C4-2 looks at this foot from below. C4-2 draws the inner bevel (left) wider; I use the outer sizes all round.</text>')
A(f'<image x="{X0}" y="{sy}" width="{SW}" height="{SH:.1f}" preserveAspectRatio="none" xlink:href="{b64(strip_big,92)}"/>')
for u in (-W,-W+BEV+LIP,-BEV-LIP,0,85,125):
    A(f'<line x1="{X(u)}" y1="{Y(-112)+8}" x2="{X(u)}" y2="{sy+SH+6:.0f}" stroke="#f3e9d6" stroke-width=".8" stroke-dasharray="2 5" opacity=".6"/>')
# depth profile
py0=sy+SH+34; ph=84
A(f'<text x="{X0}" y="{py0-8}" fill="#b9b2a6" font-size="14">Relative height along the cut, from the AI depth map (trend only, not millimetres)</text>')
A(f'<rect x="{X0}" y="{py0}" width="{SW}" height="{ph}" fill="#1d1915" stroke="#3a332b"/>')
n=len(prof)
pp=' '.join('%.1f,%.1f'%(X0+(i+0.5)/n*SW, py0+ph-4-prof[i]*(ph-10)) for i in range(n))
A(f'<polyline points="{pp}" fill="none" stroke="#ffb347" stroke-width="2"/>')
# right panel
rx=1400
A(f'<text x="{rx}" y="118" fill="#b9b2a6" font-size="14">Where each layer is in the close-up (closeD)</text>')
A(f'<image x="{rx}" y="128" width="460" height="{cdt.size[1]}" xlink:href="{b64(cdt,90)}"/>')
for n_,(px,py) in enumerate([(268,86),(196,113),(238,134),(205,160),(408,108),(150,172),(179,226)],1): num(n_,rx+px,128+py,11)
ly=128+cdt.size[1]+34
leg=[('1','Face','hammered gold plate, 12 mm thick, top at 120. Soft dents 40-70 mm wide, about 2 mm deep.'),
('2','Lip','chamfered edge of the face plate, 6 mm. Cream highlight on lit sides, dark seam on the others.'),
('3','Bevel','polished orange-gold roll, 30 mm wide (1/7 of the stroke), rounded shoulder rising 38 mm, top at 108.'),
('4','Side wall','dark bronze, vertical, 70 mm tall, set 4 mm into the stone. Lit orange by the glow.'),
('5','Slab front','dark blue-grey slate, the zero level. 85 mm of stone shows around the letter.'),
('6','Chisel edge','irregular facets at about 45 degrees, 40 mm, pale highlight on the ridge.'),
('7','Slab side','rough broken slate, 240 mm deep.')]
for i,(n_,t,d) in enumerate(leg):
    yy=ly+i*58
    num(n_,rx+12,yy-5,11)
    A(f'<text x="{rx+34}" y="{yy}" fill="#f3e9d6" font-size="15" font-weight="600">{t}</text>')
    words=d.split(); lines=[]; cur=''
    for w in words:
        if len(cur)+len(w)>62: lines.append(cur); cur=w
        else: cur=(cur+' '+w).strip()
    lines.append(cur)
    for j,l in enumerate(lines): A(f'<text x="{rx+34}" y="{yy+18+j*16}" fill="#b9b2a6" font-size="13">{l}</text>')
# D thumb with cut line
ty=ly+7*58+16; tw=150; thh=int(tw*dthumb.size[1]/dthumb.size[0])
A(f'<image x="{rx}" y="{ty}" width="{tw}" height="{thh}" xlink:href="{b64(dthumb.resize((tw*2,thh*2),Image.LANCZOS),88)}"/>')
sc=tw/350
A(f'<line x1="{rx+(2380-2190)*sc:.0f}" y1="{ty+(r0-590)*sc:.0f}" x2="{rx+(2380-2190)*sc:.0f}" y2="{ty+(r1-590)*sc:.0f}" stroke="#7fe0ff" stroke-width="3"/>')
A(f'<text x="{rx+(2380-2190)*sc+8:.0f}" y="{ty+(r1-590)*sc-2:.0f}" fill="#7fe0ff" font-size="13" font-weight="600">B-B</text>')
ev=['Measured in C4-2 at this cut:','face 57 px, bevel 9-11 px, lip 2-3 px,','wall 6-10 px (seen at an angle),','stone 31 px, chisel edge and side 20 px.','','Tripo model: face 120-125 mm and','bevel top about 110 mm above the slab.','Its slab depth is not usable (it mirrored','the front onto the back), so 240 mm','comes from sheet2 and closeD.']
for i,l in enumerate(ev): A(f'<text x="{rx+tw+18}" y="{ty+16+i*19}" fill="{"#f3e9d6" if i==0 else "#b9b2a6"}" font-size="13">{l}</text>')
A('</svg>')
html='<!doctype html><html><head><meta charset="utf-8"><title>D cross-section</title><style>body{margin:0;background:#15120f}svg{display:block;max-width:100%;height:auto;margin:0 auto}</style></head><body>'+'\n'.join(s)+'</body></html>'
open(r'D:/Claude/edh-lab-art/blender/views/cross-section-D.html','w',encoding='utf-8').write(html)
print('ok',len(html),r0,r1,SH,cdt.size,ty,thh)
