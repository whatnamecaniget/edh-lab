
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
import sys
KEY=sys.argv[1]
polys=[q for path in G[KEY] for q in flatten(path)]
res=4.0
xs,ys,D,ins=field(polys,res,52)
# mitred inner corners: at every sharp inward corner of the outline (V cuts, counter corners) the inner layers
# follow both sides straight to a point, as in C4-2, instead of wrapping the corner in an arc
XX,YY=np.meshgrid(xs,ys)
def is_in(p):
    j=int(round((p[0]-xs[0])*res)); i=int(round((p[1]-ys[0])*res))
    return 0<=i<ins.shape[0] and 0<=j<ins.shape[1] and bool(ins[i,j])
nmit=0
for P in polys:
    n=len(P)
    for k in range(n):
        V=P[k]; a=P[k-1]; b=P[(k+1)%n]
        tA=V-a; tB=b-V; la=np.hypot(*tA); lb=np.hypot(*tB)
        if la<1e-6 or lb<1e-6: continue
        tA/=la; tB/=lb
        if tA@tB>np.cos(np.radians(25)): continue          # smooth curve, not a corner
        if not (is_in(V+1.2*tA) and is_in(V-1.2*tB)): continue   # only corners that cut INTO the letter
        nA=np.array([-tA[1],tA[0]]); nB=np.array([-tB[1],tB[0]])
        if not is_in((a+V)/2+0.8*nA): nA=-nA
        if not is_in((b+V)/2+0.8*nB): nB=-nB
        R=60.0
        j0,j1=np.searchsorted(xs,V[0]-R),np.searchsorted(xs,V[0]+R); i0,i1=np.searchsorted(ys,V[1]-R),np.searchsorted(ys,V[1]+R)
        px,py=XX[i0:i1,j0:j1]-V[0],YY[i0:i1,j0:j1]-V[1]; dv=np.hypot(px,py)
        sub=D[i0:i1,j0:j1]
        wedge=(np.abs(sub-dv)<1e-6)&ins[i0:i1,j0:j1]
        dm=np.maximum(np.maximum(px*nA[0]+py*nA[1],px*nB[0]+py*nB[1]),dv/4.2)
        sub[wedge]=np.minimum(dv,np.maximum(dm,0))[wedge] if False else dm[wedge]
        nmit+=1
print('mitred corners',nmit)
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
    t=np.clip(d/27.0,0,1); return 70+38*(1-(1-t)**2.2)**(1/2.2)
levels=[(0.3,None),(0.8,None),(1.6,None),(3,None),(5,None),(7.5,None),(10.5,None),(14,None),(18,None),(22.5,None),(27,None),(27.7,105.4),(29.5,105.4),(29.75,113.6),(35.9,119.6),(36.5,120.0)]
out={'outline':[], 'levels':[]}
# outline itself: dense resample of exact polys (not marching) so the silhouette is the SVG
for P in polys: out['outline'].append(resample(P,0.75))
for d,z in levels:
    F=sd-(d/36.0)*weff
    loops=[smooth(resample(L,0.75),2) for L in march(F,xs,ys) if abs(area(L))>30]
    loops.sort(key=lambda L:-abs(area(L)))
    out['levels'].append({'d':d,'z':float(prof(d) if z is None else z),'loops':loops})
    print(d, out['levels'][-1]['z'], [len(L) for L in loops], [round(abs(area(L))) for L in loops])
# ---------- hammered face: real geometry ----------
rng=np.random.default_rng(11+sum(map(ord,KEY)))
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
    cx,cy=rng.uniform(x0,x1),rng.uniform(y0,y1); r=rng.uniform(34,90); dp=rng.uniform(3.2,6.0)
    def f(Hs,d,r=r,dp=dp): np.minimum(Hs,np.minimum(0,-dp*(1-(d/r)**2)),out=Hs)
    stamp(cx,cy,r,f)
# blur a little so the ridges are soft
def blur(A,sig):
    k=int(sig*3); t=np.arange(-k,k+1); g=np.exp(-t*t/(2*sig*sig)); g/=g.sum()
    A=np.apply_along_axis(lambda v:np.convolve(v,g,mode='same'),0,A); return np.apply_along_axis(lambda v:np.convolve(v,g,mode='same'),1,A)
H=blur(H,7.5/px2mm/cell)
# crisp round punch marks, sparser, in loose clusters like C4-2
n=int(area_mm2/(135*135)); P0=H.copy()
for _ in range(n):
    cx,cy=rng.uniform(x0,x1),rng.uniform(y0,y1); r=rng.uniform(26,46); dp=rng.uniform(2.4,4.0)
    def f(Hs,d,r=r,dp=dp):
        t=np.clip(d/r,0,1); s=1-0.5*(1+np.cos(np.pi*t)); s=0.75*s+0.25*t*t
        rim=0.0
        Hs+= -dp*(1-s)+rim
    stamp(cx,cy,r*1.5,f)
H=np.maximum(H,-12.5)
H=blur(H,1.6/px2mm/cell)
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


out['outline'].sort(key=lambda L:-abs(area(L)))
o={'outline':[P.tolist() for P in out['outline']], 'levels':[{'d':l['d'],'z':l['z'],'loops':[np.round(L,3).tolist() for L in l['loops']]} for l in out['levels']],
   'face_pts':out['face_pts'].round(3).tolist(),'face_h':out['face_h'].round(3).tolist()}
json.dump(o,open(SPD+'/layers_'+KEY+'.json','w'))
print(KEY,'loops per level',[len(l['loops']) for l in out['levels']],'outline',len(out['outline']))
