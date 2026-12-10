
import sys
from PIL import Image
c=Image.open('D:/Claude/edh-lab-art/C/C4-2.png').convert('RGB'); r=Image.open(sys.argv[1]).convert('RGB').resize(c.size,Image.LANCZOS)
box=(150,330,2650,1260); a=c.crop(box); b=r.crop(box)
o=Image.new('RGB',(a.size[0],a.size[1]*2+10)); o.paste(a,(0,0)); o.paste(b,(0,a.size[1]+10)); o.save(sys.argv[2]); print(o.size)
