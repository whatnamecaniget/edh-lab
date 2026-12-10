
import sys, numpy as np
from PIL import Image
c=np.asarray(Image.open('D:/Claude/edh-lab-art/C/C4-2.png').convert('RGB')).astype(float)/255
r=np.asarray(Image.open(sys.argv[1]).convert('RGB').resize((2752,1536))).astype(float)/255
B={'slab N-D gap':(2205,700,2235,800),'slab D counter':(2345,770,2385,830),'slab P counter':(395,640,420,740),'slab under Y':(960,700,985,760),'chamfer top UN':(1800,601,2080,608),
 'plate field':(1112,400,1140,560),'plate E floor':(1162,400,1180,520),'face D top':(2270,600,2310,660),'face D mid':(2270,800,2310,860),'face D bot':(2270,1000,2310,1060),
 'face P top':(330,560,370,620),'face P bot':(330,1020,370,1080),'face A mid':(850,800,880,850),'bevel D left':(2252,700,2258,900),'bg corner':(60,60,260,200),'glow right of D':(2585,800,2615,860),'glow under G':(1180,985,1260,1005)}
for k,(x0,y0,x1,y1) in B.items():
    a=c[y0:y1,x0:x1].reshape(-1,3).mean(0); b=r[y0:y1,x0:x1].reshape(-1,3).mean(0)
    print('%-16s C4-2 %.2f %.2f %.2f   ours %.2f %.2f %.2f'%(k,*a,*b))
