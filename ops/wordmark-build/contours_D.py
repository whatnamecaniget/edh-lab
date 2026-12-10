
import json, numpy as np, pickle
from PIL import Image, ImageDraw
SPD='D:/Claude/edh-lab-art/blender/wordmark'
G=json.load(open(SPD+'/glyphs.json'))
MMPX=6070/((2360-290)*2752/2576)
def flatten(path, steps=40):
    polys, cur = [], []
    for cmd in path:
        op=cmd[0]
        if op=='M':
            if cur: polys.append(cur)
            cur=[tuple(cmd[1:3])]
        elif op=='L': cur.append(tuple(cmd[1:3]))
        elif op=='C':
            p0=np.array(cur[-1]); p1,p2,p3=np.array(cmd[1:3]),np.array(cmd[3:5]),np.array(cmd[5:7])
            for t in np.linspace(0,1,steps)[1:]:
                cur.append(tuple((1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t*t*p2+t**3*p3))
        elif op=='Z':
            if cur: polys.append(cur); cur=[]
    if cur: polys.append(cur)
    out=[]
    for p in polys:
        p=np.array(p,float)
        if np.hypot(*(p[0]-p[-1]))<1e-6: p=p[:-1]
        out.append(p)
    return out
def field(polys, res, pad):
    allp=np.vstack(polys); lo=allp.min(0)-pad; hi=allp.max(0)+pad
    xs=np.arange(lo[0],hi[0],1.0/res); ys=np.arange(lo[1],hi[1],1.0/res)
    X,Y=np.meshgrid(xs,ys); D=np.full(X.shape,1e9); ins=np.zeros(X.shape,bool)
    for P in polys:
        for a,b in zip(P,np.roll(P,-1,0)):
            d=b-a; L2=max(d@d,1e-12)
            t=np.clip(((X-a[0])*d[0]+(Y-a[1])*d[1])/L2,0,1) if False else None
        # banded distance
        for a,b in zip(P,np.roll(P,-1,0)):
            band=pad+2
            i0,i1=np.searchsorted(ys,min(a[1],b[1])-band),np.searchsorted(ys,max(a[1],b[1])+band)
            j0,j1=np.searchsorted(xs,min(a[0],b[0])-band),np.searchsorted(xs,max(a[0],b[0])+band)
            px,py=X[i0:i1,j0:j1],Y[i0:i1,j0:j1]
            d=b-a; L2=max(d@d,1e-12)
            t=np.clip(((px-a[0])*d[0]+(py-a[1])*d[1])/L2,0,1)
            D[i0:i1,j0:j1]=np.minimum(D[i0:i1,j0:j1],np.hypot(px-(a[0]+t*d[0]),py-(a[1]+t*d[1])))
            if a[1]!=b[1]:
                cond=(a[1]>Y)!=(b[1]>Y)
                xsx=a[0]+(Y-a[1])*(b[0]-a[0])/(b[1]-a[1])
                ins^=cond&(X<xsx)
    return xs,ys,D,ins
def march(F,xs,ys):
    segs=[]
    def interp(p1,p2,f1,f2):
        t=f1/(f1-f2); return (p1[0]+(p2[0]-p1[0])*t,p1[1]+(p2[1]-p1[1])*t)
    B=F>0
    idx=np.argwhere((B[:-1,:-1]!=B[1:,:-1])|(B[:-1,:-1]!=B[:-1,1:])|(B[:-1,:-1]!=B[1:,1:]))
    for i,j in idx:
        f=(F[i,j],F[i,j+1],F[i+1,j+1],F[i+1,j]); p=((xs[j],ys[i]),(xs[j+1],ys[i]),(xs[j+1],ys[i+1]),(xs[j],ys[i+1])); e={}
        for k in range(4):
            a,b=k,(k+1)%4
            if (f[a]>0)!=(f[b]>0):
                key=(('h' if k in (0,2) else 'v'), i+(1 if k==2 else 0), j+(1 if k==1 else 0)); e[k]=(key,interp(p[a],p[b],f[a],f[b]))
        ks=sorted(e)
        if len(ks)==2: segs.append((e[ks[0]],e[ks[1]]))
        elif len(ks)==4:
            c=sum(f)/4
            if (c>0)==(f[0]>0): segs+=[(e[0],e[1]),(e[2],e[3])]
            else: segs+=[(e[0],e[3]),(e[1],e[2])]
    adj={}; pos={}
    for (k1,q1),(k2,q2) in segs:
        adj.setdefault(k1,[]).append(k2); adj.setdefault(k2,[]).append(k1); pos[k1]=q1; pos[k2]=q2
    seen=set(); loops=[]
    for s0 in adj:
        if s0 in seen: continue
        loop=[s0]; seen.add(s0); prev=None; cur=s0
        while True:
            nxt=[n for n in adj[cur] if n!=prev and n not in seen]
            if not nxt: break
            prev,cur=cur,nxt[0]; seen.add(cur); loop.append(cur)
        if len(loop)>8: loops.append(np.array([pos[k] for k in loop]))
    return loops
def area(P): x,y=P[:,0],P[:,1]; return 0.5*np.sum(x*np.roll(y,-1)-np.roll(x,-1)*y)
def resample(P,step):
    Q=np.vstack([P,P[:1]]); s=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]; n=max(8,int(round(s[-1]/step)))
    t=np.linspace(0,s[-1],n,endpoint=False); return np.c_[np.interp(t,s,Q[:,0]),np.interp(t,s,Q[:,1])]
def smooth(P,k=2):
    for _ in range(k): P=0.25*np.roll(P,1,0)+0.5*P+0.25*np.roll(P,-1,0)
    return P
# ---------- letter D ----------
polys=flatten(G['D'][0])+flatten(G['D'][1])
res=4.0
xs,ys,D,ins=field(polys,res,20)
Dm=np.where(ins,D,0.0)
# local half-width: max of inside distance in a neighbourhood
W=36.0/MMPX
r=int(W*res*1.6); M=Dm.copy()
for ax in (0,1):
    for sgn in (1,-1):
        s=1; A=M.copy()
        while s<=r: A=np.maximum(A,np.roll(A,sgn*s,ax)); s*=2
        M=A
weff=np.minimum(W,0.62*M)
sd=np.where(ins,D,-D)
def prof(d):   # mm from outline -> height mm
    t=np.clip(d/28.0,0,1); return 70+38*(1-(1-t)**2.2)**(1/2.2)
levels=[(0.3,None),(0.8,None),(1.6,None),(3,None),(5,None),(7.5,None),(10.5,None),(14,None),(18,None),(23,None),(28,None),(29.6,107.6),(30.0,107.6),(30.25,113.6),(35.4,119.6),(36.0,120.0)]
out={'outline':[], 'levels':[]}
# outline itself: dense resample of exact polys (not marching) so the silhouette is the SVG
for P in polys: out['outline'].append(resample(P,0.75))
for d,z in levels:
    F=sd-(d/36.0)*weff
    loops=[smooth(resample(L,0.75),2) for L in march(F,xs,ys)]
    loops.sort(key=lambda L:-abs(area(L)))
    out['levels'].append({'d':d,'z':float(prof(d) if z is None else z),'loops':loops})
    print(d, out['levels'][-1]['z'], [len(L) for L in loops], [round(abs(area(L))) for L in loops])
# ---------- hammered face: real geometry ----------
rng=np.random.default_rng(11)
H=np.zeros(D.shape)                      # mm, <=0 = dent
px2mm=MMPX; cell=1.0/res                 # px per grid cell
def stamp(cx,cy,r_mm,fn):
    r=r_mm/px2mm; j0=int((cx-r-xs[0])/cell); j1=int((cx+r-xs[0])/cell)+2; i0=int((cy-r-ys[0])/cell); i1=int((cy+r-ys[0])/cell)+2
    j0=max(j0,0); i0=max(i0,0); j1=min(j1,len(xs)); i1=min(i1,len(ys))
    if j1<=j0 or i1<=i0: return
    xx,yy=np.meshgrid(xs[j0:j1],ys[i0:i1]); d=np.hypot(xx-cx,yy-cy)*px2mm
    fn(H[i0:i1,j0:j1],d)
x0,x1,y0,y1=xs[0],xs[-1],ys[0],ys[-1]; area_mm2=(x1-x0)*(y1-y0)*px2mm**2
# soft overlapping hammer blows (spherical caps, min-combined -> gentle ridges between them)
n=int(area_mm2/(46*46))
for _ in range(n):
    cx,cy=rng.uniform(x0,x1),rng.uniform(y0,y1); r=rng.uniform(30,85); dp=rng.uniform(2.5,4.8)
    def f(Hs,d,r=r,dp=dp): np.minimum(Hs,np.minimum(0,-dp*(1-(d/r)**2)),out=Hs)
    stamp(cx,cy,r,f)
# blur a little so the ridges are soft
def blur(A,sig):
    k=int(sig*3); t=np.arange(-k,k+1); g=np.exp(-t*t/(2*sig*sig)); g/=g.sum()
    A=np.apply_along_axis(lambda v:np.convolve(v,g,mode='same'),0,A); return np.apply_along_axis(lambda v:np.convolve(v,g,mode='same'),1,A)
H=blur(H,2.2/px2mm/cell)
# crisp round punch marks, sparser, in loose clusters like C4-2
n=int(area_mm2/(112*112)); P0=H.copy()
for _ in range(n):
    cx,cy=rng.uniform(x0,x1),rng.uniform(y0,y1); r=rng.uniform(16,30); dp=rng.uniform(3.0,5.0)
    def f(Hs,d,r=r,dp=dp):
        t=np.clip(d/r,0,1); s=t*t*(3-2*t); s=0.35*s+0.65*np.clip((d-0.45*r)/(0.55*r),0,1)**1.5
        rim=0.0
        Hs+= -dp*(1-s)+rim
    stamp(cx,cy,r*1.5,f)
H=np.maximum(H,-9.5)
H=blur(H,0.9/px2mm/cell)
# fade to flat at the edge of the face plate
dist_edge=(sd-weff)*px2mm                          # mm inside the face edge
fade=np.clip(dist_edge/9.0,0,1); fade=fade*fade*(3-2*fade)
H*=fade
# interior points on a jittered hex grid, 3 mm
step=3.0/px2mm; pts=[]
yy=np.arange(y0,y1,step*0.866)
for r_i,yv in enumerate(yy):
    xv=np.arange(x0+(step/2 if r_i%2 else 0),x1,step)
    pts.append(np.c_[xv,np.full(len(xv),yv)])
pts=np.vstack(pts); pts+=rng.uniform(-0.18,0.18,pts.shape)*step
def samp(A,p):
    fx=(p[:,0]-xs[0])/cell; fy=(p[:,1]-ys[0])/cell; j=np.clip(fx.astype(int),0,len(xs)-2); i=np.clip(fy.astype(int),0,len(ys)-2); u=fx-j; v=fy-i
    return A[i,j]*(1-u)*(1-v)+A[i,j+1]*u*(1-v)+A[i+1,j]*(1-u)*v+A[i+1,j+1]*u*v
de=samp(dist_edge,pts); keep=de>1.6; pts=pts[keep]
out['face_pts']=pts; out['face_h']=samp(H,pts)
# heights for the last ring (face edge) are 0 by the fade
print('face pts',len(pts),'h range',out['face_h'].min(),out['face_h'].max())
Image.fromarray(np.uint8(np.clip((H+6)/7,0,1)*255)).save('D:/Temp/claude/s/232022245937/scratchpad/dbg_height.png')

# ---------- slab front: real geometry (undulation + carved cracks) ----------
RID=np.array(json.load(open('D:/Temp/claude/s/232022245937/scratchpad/slabpts.json'))['ridge'],float)
CR=json.load(open('D:/Temp/claude/s/232022245937/scratchpad/cracks.json'))
sxs,sys_,sD_,sins=field([RID],2.0,12)
ssd=np.where(sins,sD_,-sD_)
rng2=np.random.default_rng(5)
step=4.0/MMPX; P_=[]
for r_i,yv in enumerate(np.arange(sys_[0],sys_[-1],step*0.866)):
    xv=np.arange(sxs[0]+(step/2 if r_i%2 else 0),sxs[-1],step); P_.append(np.c_[xv,np.full(len(xv),yv)])
P_=np.vstack(P_); P_+=rng2.uniform(-0.2,0.2,P_.shape)*step
def samp2(A,p,xs_,ys_,c):
    fx=(p[:,0]-xs_[0])/c; fy=(p[:,1]-ys_[0])/c; j=np.clip(fx.astype(int),0,len(xs_)-2); i=np.clip(fy.astype(int),0,len(ys_)-2); u=fx-j; v=fy-i
    return A[i,j]*(1-u)*(1-v)+A[i,j+1]*u*(1-v)+A[i+1,j]*(1-u)*v+A[i+1,j+1]*u*v
P_=P_[samp2(ssd,P_,sxs,sys_,0.5)>4.0]
# broad undulation, +-2.5 mm
def undul(p):
    h=np.zeros(len(p))
    for _ in range(40):
        c=np.array([rng2.uniform(sxs[0],sxs[-1]),rng2.uniform(sys_[0],sys_[-1])]); s=rng2.uniform(35,110); a=rng2.uniform(-2.6,2.6)
        h+=a*np.exp(-np.sum((p-c)**2,axis=1)/(2*s*s))
    return h
st_=rng2.bit_generator.state
# crack samples
cpts=[]; ch=[]; cen=[]; chw=[]
for c in CR:
    Q=np.array(c['pts'],float); s=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]; n=max(6,int(s[-1]/0.7)); t=np.linspace(0,s[-1],n)
    X_=np.interp(t,s,Q[:,0]); Y_=np.interp(t,s,Q[:,1]); C_=np.c_[X_,Y_]
    for _ in range(3): C_[1:-1]=0.25*C_[:-2]+0.5*C_[1:-1]+0.25*C_[2:]
    u=t/s[-1]
    tap=np.clip(1-u,0,1)**0.55 if c['open'] else np.sin(np.pi*np.clip(u,0,1))**0.5
    tap=tap*(1+0.25*np.sin(u*17+c['w']))            # uneven width
    hw=np.maximum(1.25*c['w']/2*tap,0.0); dep=1.9*c['w']*MMPX*np.clip(tap,0,1)**0.8
    T=np.gradient(C_,axis=0); T/=np.maximum(np.hypot(*T.T)[:,None],1e-9); Nn=np.c_[-T[:,1],T[:,0]]
    for k in range(len(C_)):
        if hw[k]<0.25: continue
        cpts+= [C_[k], C_[k]+Nn[k]*hw[k], C_[k]-Nn[k]*hw[k], C_[k]+Nn[k]*(hw[k]+1.1), C_[k]-Nn[k]*(hw[k]+1.1)]
        ch+=  [-dep[k], 0.0, 0.0, None, None]
        cen.append(C_[k]); chw.append(hw[k])
cen=np.array(cen); chw=np.array(chw)
# drop grid points inside or right next to a crack
keep=np.ones(len(P_),bool)
for i0 in range(0,len(P_),20000):
    d=np.hypot(P_[i0:i0+20000,None,0]-cen[None,:,0],P_[i0:i0+20000,None,1]-cen[None,:,1]); keep[i0:i0+20000]=np.all(d>chw[None,:]+1.6,axis=1)
P_=P_[keep]
rng2=np.random.default_rng(6); hgrid=undul(P_)
rng2=np.random.default_rng(6); cp_=np.array(cpts); hc=undul(cp_)
hc=np.array([hc[i]+(ch[i] if ch[i] is not None else 0.0) for i in range(len(cp_))])
ins_c=samp2(ssd,cp_,sxs,sys_,0.5)>2.5
out['slab_pts']=np.vstack([P_,cp_[ins_c]]); out['slab_h']=np.r_[hgrid,hc[ins_c]]
out['slab_cav']=np.r_[np.zeros(len(P_)),np.array([1.0 if (c is not None and c<0) else 0.0 for c in ch])[ins_c]]
# glow halo rings: outward level sets of the ridge polygon (smooth, cannot fold)
hxs,hys,hD,hins=field([RID],0.5,235)
hsd=np.where(hins,hD,-hD)
out['halo']=[]
for off,val in ((2,1.0),(34,0.60),(62,0.32),(102,0.13),(152,0.04),(212,0.0)):
    lp=march(-(hsd+off),hxs,hys); lp.sort(key=lambda L_:-abs(area(L_)))
    out['halo'].append({'val':val,'loop':smooth(resample(lp[0],6.0),3)})
print('slab pts',len(out['slab_pts']),'crack pts',int(ins_c.sum()))

# ---------- slab piece ----------
SC=np.load(SPD+'/slab_v3_corners.npy'); print('slab corners',SC.shape, SC[:,0].min(),SC[:,0].max())
slab_old=flatten(G['slab'][0])[0]
pickle.dump({'D':out,'slab_v3':SC,'slab_old':slab_old,'MMPX':MMPX},open('D:/Temp/claude/s/232022245937/scratchpad/contours.pkl','wb'))
# debug picture
c=Image.open('D:/Claude/edh-lab-art/C/C4-2.png').convert('RGB')
box=(2100,480,2620,1240); k=2
im=c.crop(box).resize(((box[2]-box[0])*k,(box[3]-box[1])*k),Image.LANCZOS); dr=ImageDraw.Draw(im)
T=lambda P:[((x-box[0])*k,(y-box[1])*k) for x,y in P]
for P in out['outline']: dr.line(T(P)+T(P[:1]),fill=(0,255,255),width=1)
for lv in out['levels']:
    if lv['d'] in (28,30.25,36.0):
        for L in lv['loops']: dr.line(T(L)+T(L[:1]),fill=(255,0,255) if lv['d']==36.0 else (0,255,0),width=1)
dr.line(T(SC)+T(SC[:1]),fill=(255,255,0),width=2)
dr.line(T(slab_old)+T(slab_old[:1]),fill=(255,80,80),width=1)
im.save('D:/Temp/claude/s/232022245937/scratchpad/dbg_contours.png')
