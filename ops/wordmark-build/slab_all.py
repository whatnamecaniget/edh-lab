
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
out={}
# ---------- slab front: real geometry (undulation + carved cracks) ----------
RJ=json.load(open(SPD+'/slab_ridge_all.json')); RID=np.array(RJ['ridge'],float)
CR=json.load(open(SPD+'/D_cracks.json'))
sxs,sys_,sD_,sins=field([RID],2.0,12)
ssd=np.where(sins,sD_,-sD_)
rng2=np.random.default_rng(5)
step=5.0/MMPX; P_=[]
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
    for _ in range(170):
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
for off,val in ((2,1.0),(18,0.80),(34,0.60),(48,0.45),(62,0.32),(82,0.21),(102,0.13),(127,0.075),(152,0.04),(182,0.015),(212,0.0)):
    lp=march(-(hsd+off),hxs,hys); lp.sort(key=lambda L_:-abs(area(L_)))
    out['halo'].append({'val':val,'loop':smooth(resample(lp[0],3.0),4)})
print('slab pts',len(out['slab_pts']),'crack pts',int(ins_c.sum()))


o={'ridge':RJ['ridge'],'cw':RJ['cw'],'slab_pts':out['slab_pts'].round(3).tolist(),'slab_h':out['slab_h'].round(3).tolist(),'slab_cav':out['slab_cav'].tolist(),
   'halo':[{'val':h['val'],'loop':h['loop'].round(2).tolist()} for h in out['halo']]}
json.dump(o,open(SPD+'/slab_all.json','w')); print('halo loops',[len(h['loop']) for h in out['halo']])
