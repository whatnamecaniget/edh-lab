
# Rune strips for the O's rings: Elder Futhark strokes drawn as white on black, one strip per ring.
from PIL import Image, ImageDraw
S=[(0,0),(0,2)]
R={'F':[S,[(0,2),(1,1.5)],[(0,1.3),(1,0.8)]],'U':[[(0,0),(0,2),(1,1.2),(1,0)]],'A':[S,[(0,2),(1,1.4)],[(0,1.3),(1,0.7)]],'R':[S,[(0,2),(1,1.5),(0,1),(1,0)]],
 'K':[[(1,1.6),(0,1),(1,0.4)]],'C':[[(1,1.6),(0,1),(1,0.4)]],'G':[[(0,0),(1,2)],[(0,2),(1,0)]],'W':[S,[(0,2),(1,1.5),(0,1)]],'H':[S,[(1,0),(1,2)],[(0,1.3),(1,0.7)]],
 'N':[[(0.5,0),(0.5,2)],[(0,1.3),(1,0.7)]],'I':[[(0.5,0),(0.5,2)]],'Y':[[(0.6,1.9),(0.1,1.4),(0.6,0.9)],[(0.4,1.1),(0.9,0.6),(0.4,0.1)]],
 'P':[S,[(0,2),(0.6,1.6),(1,2)],[(0,0),(0.6,0.4),(1,0)]],'T':[[(0.5,0),(0.5,2)],[(0,1.4),(0.5,2),(1,1.4)]],'B':[S,[(0,2),(1,1.5),(0,1),(1,0.5),(0,0)]],
 'E':[[(0,0),(0,2),(0.5,1.4),(1,2),(1,0)]],'M':[S,[(1,0),(1,2)],[(0,2),(1,1)],[(1,2),(0,1)]],'L':[S,[(0,2),(1,1.3)]],'D':[S,[(1,0),(1,2)],[(0,2),(1,0)],[(0,0),(1,2)]],
 'O':[[(0.5,2),(0,1.3),(0.5,0.6),(1,1.3),(0.5,2)],[(0.25,0.95),(1,0)],[(0.75,0.95),(0,0)]]}
def strip(text, path, W=4096, H=192):
    im=Image.new('L',(W,H),0); d=ImageDraw.Draw(im)
    n=len(text); cell=W/n; gw=min(cell*0.52,H*0.30); gh=H*0.62; y0=(H-gh)/2
    for i,ch in enumerate(text):
        cx=(i+0.5)*cell
        if ch==' ':
            for dy in (-0.18,0.18): d.ellipse([cx-5,H/2+dy*gh-5,cx+5,H/2+dy*gh+5],fill=255)
            continue
        for pl in R[ch]:
            pts=[(cx-gw/2+x*gw, y0+(2-y)/2*gh) for x,y in pl]; d.line(pts,fill=255,width=11,joint='curve')
            for p in pts: d.ellipse([p[0]-5.5,p[1]-5.5,p[0]+5.5,p[1]+5.5],fill=255)
    im.save(path)
D='D:/Claude/edh-lab-art/blender/tex/'
strip('EDH PLAYGROUND EDH PLAYGROUND ', D+'runes_hoop.png')
strip('WHITE BLUE BLACK RED GREEN ', D+'runes_a.png', 3072)
strip('COMMANDER COMMANDER ', D+'runes_b.png', 3072)
strip('EDH PLAYGROUND ', D+'runes_c.png', 3072)
print('ok')
