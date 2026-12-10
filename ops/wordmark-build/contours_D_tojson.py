
import pickle, json
d=pickle.load(open('D:/Temp/claude/s/232022245937/scratchpad/contours.pkl','rb'))
D=d['D']
o={'outline':[P.tolist() for P in D['outline']], 'levels':[{'d':l['d'],'z':l['z'],'loops':[L.tolist() for L in l['loops']]} for l in D['levels']],
   'face_pts':D['face_pts'].round(3).tolist(),'face_h':D['face_h'].round(3).tolist(),
   'slab_pts':D['slab_pts'].round(3).tolist(),'slab_h':D['slab_h'].round(3).tolist(),'slab_cav':D['slab_cav'].tolist(),
   'halo':[{'val':h['val'],'loop':h['loop'].round(2).tolist()} for h in D['halo']],
   'ridge':json.load(open('D:/Temp/claude/s/232022245937/scratchpad/slabpts.json'))['ridge'],'cw':json.load(open('D:/Temp/claude/s/232022245937/scratchpad/slabpts.json'))['cw']}
json.dump(o,open('D:/Claude/edh-lab-art/blender/wordmark/D_layers.json','w'))
print('ok')
