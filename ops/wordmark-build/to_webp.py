# PNG bakes from export_web.py -> the files the site loads (system Python with Pillow). Usage: to_webp.py <static/proto dir>
import sys, shutil
from PIL import Image
SRC = 'D:/Claude/edh-lab-art/blender/web/'; DST = sys.argv[1].rstrip('/') + '/'
for src, dst, q in (('letters', 'wm-letters', 90), ('letters_n', 'wm-letters-n', 90), ('stone', 'wm-stone', 90), ('stone_n', 'wm-stone-n', 90),
                    ('gyro', 'wm-gyro', 92), ('wm2_coreglow', 'wm-coreglow', 92), ('wm2_corehalo', 'wm-corehalo', 92), ('d2_halo_slab', 'wm-halo', 92)):
    Image.open(SRC + src + '.png').convert('RGB').save(DST + dst + '.webp', 'WEBP', quality=q, method=6)
for f in ('wordmark.glb', 'wordmark.json'):
    shutil.copy(SRC + f, DST + f)
