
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

# EDH plate: ridge outline + dense front points with pillowed panels, grooves, carved EDH and runes (real geometry)
RID=np.array([(1022,358),(1040,342),(1195,346),(1215,353),(1330,346),(1450,349),(1480,358),(1540,355),(1552,348),(1645,344),(1720,342),(1731,352),(1733,425),(1727,465),(1733,510),(1733,560),(1732,600),(1650,599),(1605,603),(1565,624),(1530,647),(1498,624),(1465,605),(1400,600),(1250,599),(1107,600),(1023,598),(1020,598),(1021,515),(1016,465),(1023,425)],float)
RID[RID[:,1]>585,1]-=19      # bottom edge overlaps the slab's top chamfer: the plate stands proud of the slab and overhangs it
CWs=[21 if p[1]>570 else 9 for p in RID]
rng=np.random.default_rng(21)
pxs,pys,pD,pins=field([RID],2.0,12); psd=np.where(pins,pD,-pD)
def samp2(A,p,xs_,ys_,c):
    fx=(p[:,0]-xs_[0])/c; fy=(p[:,1]-ys_[0])/c; j=np.clip(fx.astype(int),0,len(xs_)-2); i=np.clip(fy.astype(int),0,len(ys_)-2); u=fx-j; v=fy-i
    return A[i,j]*(1-u)*(1-v)+A[i,j+1]*u*(1-v)+A[i+1,j]*(1-u)*v+A[i+1,j+1]*u*v
step=2.5/MMPX; P_=[]
for r_i,yv in enumerate(np.arange(pys[0],pys[-1],step*0.866)):
    xv=np.arange(pxs[0]+(step/2 if r_i%2 else 0),pxs[-1],step); P_.append(np.c_[xv,np.full(len(xv),yv)])
P_=np.vstack(P_); P_+=rng.uniform(-0.15,0.15,P_.shape)*step
P_=P_[samp2(psd,P_,pxs,pys,0.5)>3.0]
x,y=P_[:,0],P_[:,1]
sm=lambda t: np.clip(t,0,1)**2*(3-2*np.clip(t,0,1))
# three pillowed fields separated by two vertical grooves
GL,GR=1099.0,1651.0
wob=1.6*np.sin(y*0.11)+1.0*np.sin(y*0.031+1.3)
dgl=np.abs(x-(GL+wob)); dgr=np.abs(x-(GR-wob))
dedge=samp2(psd,P_,pxs,pys,0.5)
dpanel=np.minimum(np.minimum(dgl,dgr),dedge)
h=-22.0*(1-sm(dpanel/9.0))**1.25
groove=np.minimum(dgl,dgr); h=np.minimum(h,-22.0*(1-sm(groove/5.0))-0.0)
# broad undulation
for _ in range(260):
    c=np.array([rng.uniform(pxs[0],pxs[-1]),rng.uniform(pys[0],pys[-1])]); s=rng.uniform(9,60); a=rng.uniform(-2.6,2.6)
    h+=a*np.exp(-((x-c[0])**2+(y-c[1])**2)/(2*s*s))
# carved EDH: sloped chisel walls down to a flat floor
ep=[q for k in ('edh_E','edh_D','edh_H') for path in G[k] for q in flatten(path)]
exs,eys,eD,eins=field(ep,3.0,10); esd=np.where(eins,eD,-eD)
se=samp2(esd,P_,exs,eys,1/3.0); inb=(x>exs[0])&(x<exs[-1])&(y>eys[0])&(y<eys[-1]); se=np.where(inb,se,-9)
# irregular, chipped letter edges: smooth random wobble plus a few real bites
near=np.where((se>-9)&(se<9))[0]; wobn=np.zeros(len(P_))
for _ in range(520):
    c=np.array([rng.uniform(exs[0],exs[-1]),rng.uniform(eys[0],eys[-1])]); s=rng.uniform(3.5,9.0); a=rng.uniform(-1.5,1.5)
    wobn[near]+=a*np.exp(-((x[near]-c[0])**2+(y[near]-c[1])**2)/(2*s*s))
for _ in range(46):
    k=near[rng.integers(len(near))]; c=P_[k]; s=rng.uniform(2.2,4.2)
    wobn[near]+=rng.uniform(2.0,3.6)*np.exp(-((x[near]-c[0])**2+(y[near]-c[1])**2)/(2*s*s))
se=se+wobn
carve=sm(se/3.0); h-=40.0*carve
cav=np.maximum(0.85*sm((se-1.0)/5.0),0.75*(1-sm(groove/4.0)))
# runes: V-cut strokes
tri=lambda cx,ya,yb,w:[(cx,ya),(cx-w,yb),(cx+w,yb),(cx,ya)]
RUN=[tri(1055,367,390,21),[(1040,437),(1055,412),(1067,432),(1077,427)],tri(1055,457,485,19),tri(1055,502,525,21),tri(1055,545,567,19),
     tri(1692,397,372,20),tri(1692,437,415,20),tri(1692,482,460,20),[(1675,505),(1685,522),(1695,507),(1710,502)],tri(1692,570,547,20)]
dr_=np.full(len(P_),1e9)
for pl in RUN:
    for a,b in zip(pl,pl[1:]):
        a=np.array(a,float); b=np.array(b,float); d=b-a; t=np.clip(((x-a[0])*d[0]+(y-a[1])*d[1])/(d@d),0,1)
        dr_=np.minimum(dr_,np.hypot(x-(a[0]+t*d[0]),y-(a[1]+t*d[1])))
rv=np.clip(1-dr_/3.4,0,1); h-=17.0*rv; cav=np.maximum(cav,0.8*sm(rv*1.6))
# cracks and cuts in the plate (placed from C4-2: the big one above the H, chips on the frame)
PCR=[([(1543,346),(1541,362),(1538,386)],8.0),          # the wedge cut in the top edge above the H (traced from C4-2 at 4x)
     ([(1513,431),(1505,446)],2.6),([(1499,496),(1504,505),(1509,513)],2.6),   # two short slashes in the H
     ([(1203,347),(1207,357)],5.0),([(1146,436),(1150,447),(1146,456)],3.6),   # notch in the top edge, bite in the frame left of the E
     ([(1022,500),(1034,506)],3.0),([(1648,350),(1652,372)],3.0),([(1608,498),(1618,512)],2.4)]
for pl,wc in PCR:
    dcr=np.full(len(P_),1e9); L_=0.0
    for a,b in zip(pl,pl[1:]):
        a=np.array(a,float); b=np.array(b,float); d=b-a; t=np.clip(((x-a[0])*d[0]+(y-a[1])*d[1])/(d@d),0,1)
        dcr=np.minimum(dcr,np.hypot(x-(a[0]+t*d[0]),y-(a[1]+t*d[1])))
    tt_=np.zeros(len(P_)); L0=np.array(pl[0],float); L1=np.array(pl[-1],float); tt_=np.clip(((x-L0[0])*(L1[0]-L0[0])+(y-L0[1])*(L1[1]-L0[1]))/max(((L1-L0)@(L1-L0)),1e-6),0,1)
    cvv=np.clip(1-dcr/(wc/2*(1.0-0.75*tt_)),0,1); h-=2.2*wc*MMPX*cvv; cav=np.maximum(cav,0.9*sm(cvv*1.5))
h=np.maximum(h,-50.0)
# keep the rim flat where it meets the ridge
h*=sm(dedge/3.0)
# halo
hxs,hys,hD,hins=field([np.array([(1016,342),(1736,342),(1736,606),(1016,606)],float)],0.5,235); hsd=np.where(hins,hD,-hD); halo=[]
for off,val in ((2,1.0),(34,0.60),(62,0.32),(102,0.13),(152,0.04),(212,0.0)):
    lp=march(-(hsd+off),hxs,hys); lp.sort(key=lambda L_:-abs(area(L_))); halo.append({'val':val,'loop':smooth(resample(lp[0],6.0),3).round(2).tolist()})
json.dump({'ridge':RID.tolist(),'cw':CWs,'slab_pts':P_.round(3).tolist(),'slab_h':h.round(3).tolist(),'slab_cav':cav.round(3).tolist(),'halo':halo},open(SPD+'/plate_all.json','w'))
print('plate pts',len(P_),'h',h.min(),h.max())
