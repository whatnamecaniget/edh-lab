
import sys
from PIL import Image
c=Image.open('D:/Claude/edh-lab-art/C/C4-2.png').convert('RGB'); r=Image.open(sys.argv[1]).convert('RGB').resize(c.size,Image.LANCZOS)
box=tuple(int(v) for v in sys.argv[2].split(',')); k=float(sys.argv[3])
sz=(int((box[2]-box[0])*k),int((box[3]-box[1])*k))
a=c.crop(box).resize(sz,Image.LANCZOS); b=r.crop(box).resize(sz,Image.LANCZOS)
o=Image.new('RGB',(sz[0]*2+10,sz[1])); o.paste(a,(0,0)); o.paste(b,(sz[0]+10,0)); o.save(sys.argv[4])
