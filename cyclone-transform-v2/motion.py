"""The change with the rider held on the spot: the body stands up where it sat, the bike's parts fly to it, and the armour locks on limb by limb.
pin.py <worker> <workers> <first frame | a,b,c> <out dir>"""
import sys;sys.path.insert(0,'.')
import paint,scott;from scott import *;from PIL import ImageFilter;from scipy.ndimage import gaussian_filter
# ---- the beat: when each limb of the armour locks on, as a share of the change
T=dict(shin_R=.12,shin_L=.22,thigh=.32,hips=.42,chest=.52,arm_R=.62,arm_L=.72,pack=.83,head=.93)
IN,OUT=.032,.075
STAND=(.14,.62);ARMS=(.10,.56);RISE=1.105
glow=lambda k,t:float(np.clip((k-t+IN)/IN,0,1)) if k<t else float(np.clip(1-(k-t)/OUT,0,1))**1.5
ease=lambda a,b,k:(lambda t:t*t*t*(t*(6*t-15)+10))(float(np.clip((k-a)/(b-a),0,1)))
# ---- the bike's parts: which limb they go to, when they leave, when they arrive, and how wide they swing (metres: out, up, back)
def plan(n):
    R=n.endswith(('005','009','Der002','Der003','089','020','022','025')) ;q=n[5:] if n[:5]=='Part.' else n
    if q=='tapa008':return 'upper_leg_R',2.,T['thigh'],(0,0,0)
    if q=='Parabrisas002':return 'chest',.21,T['chest'],(0,.05,.25)
    if q in('COSTIZ005','Hose020','Hose022','Hose021'):return 'lower_leg_R',.0,T['shin_R'],(-.22,0,0)
    if q in('COSTIZ004','Hose019','Hose024','Hose023'):return 'lower_leg_L',.06,T['shin_L'],(.22,0,0)
    if q in('flap_pelvis005','Hose021'):return 'upper_leg_R',.16,T['thigh'],(-.25,0,0)
    if q in('flap_pelvis004','Hose023'):return 'upper_leg_L',.16,T['thigh'],(.25,0,0)
    if q in('entrepierna002','C-Ext011','C-Ext012','C-Ext014','Line023'):return 'hips',.22,T['hips'],(0,0,.32)
    if q in('Pechera002','RLuzfrontal004','RLuzfrontal005','tanque003','tapa008','Parabrisas002','Object045','Object046','Box025','Box026','HombLuces004','HombLuces005','Line025','Line026'):return 'chest',.21,T['chest'],(0,.10,.16)
    if q in('Arma002','Gengon009','suspencion_Der002','suspencion_Der003','Cylinder089'):return 'lower_arm_R',.27,.60,(-.38,0,.10)
    if q in('Gengon008','suspension_izq002','suspension_izq003','Cylinder090'):return 'lower_arm_L',.27,.70,(.42,0,.12)
    if q in('C-Ext013',):return 'chest',.24,T['chest'],(0,-.05,-.12)
    if q in('Line024','Turbina002'):return 'chest',.30,.58,(0,0,-.22)
    if q in('Wheel.Rear','Hub.Rear','LLantaas010','Turbs010','Flap005','Object043','Object044','Cylinder087'):return 'chest',.13,.60,(-.22,-.10,-.75)
    if q in('Wheel.Front','Hub.Front','LLantaas008','Turbs008','Flap004','Object040','Object041','Cylinder085'):return 'chest',.33,.78,(.85,0,.0)
    return 'chest',.33,T['chest'],(0,.1,.1)
GROUP=lambda limb,n:{'lower_leg_R':'shin_R','lower_leg_L':'shin_L','upper_leg_R':'thigh','upper_leg_L':'thigh','hips':'hips','lower_arm_R':'arm_R','lower_arm_L':'arm_L'}.get(limb,'pack' if plan(n)[2]!=T['chest'] else 'chest')
WH=dict(at=(.28,1.69,-.24),r=.76)
def side(l,s):
    return {'lower_leg':'shin_','foot':'shin_','toe':'shin_','kneecap':'shin_','upper_arm':'arm_','lower_arm':'arm_','hand':'arm_'}[l]+s if l in('lower_leg','foot','toe','kneecap','upper_arm','lower_arm','hand') else 'thigh' if l=='upper_leg' else l
class Pin:
    def __init__(s):
        x=s.x=paint.load(True);s.sc=Scott(x.cy.r);r=x.cy.r;b=x.cy.b;s.b=b
        s.L0=x.old(0.)[1];s.St=x.St[1];s.W0=r.world(s.L0);s.We=x.We;s.h0=s.W0[r.idx['hips']][:3,3].copy()
        s.off=np.array([s.h0[0]-s.We[r.idx['hips']][0,3],0,s.h0[2]-s.We[r.idx['hips']][2,3]])     # the armour's own stance, moved to where the rider sits
        # bike: every part rigid on one joint
        m=b.meshes[0];nm=np.array([b.nodes[i]['name'] for i in m['jts']]);vn=nm[m['vj']];fn=vn[m['f'][:,0]];s.bp=[];ib={n:m['ib'][i] for i,n in enumerate(nm)};s.clipW={}
        for n in np.unique(vn):
            f=m['f'][fn==n];u,i=np.unique(f,return_inverse=True);c=(m['p'][u].min(0)+m['p'][u].max(0))/2;s.bp.append(dict(n=n,p=m['p'][u]-c,nn=m['n'][u],uv=m['uv'][u],f=i.reshape(-1,3),c=c,ib=ib[n]))
        s.end={n:b.world(x.St[0])[b.idx[n]]@ib[n] for n in np.unique(vn)}
        ce={q['n']:s.end[q['n']][:3,:3]@q['c']+s.end[q['n']][:3,3] for q in s.bp};s.ce=ce;ce['Part.Parabrisas002']=ce['Part.Pechera002']+np.array([.02,.12,.16]);ce['Part.Turbina002']=ce['Part.Turbina002']+np.array([0,.22,0])
        # armour: limb of every face; its back pack taken from its chest
        g=x.n;m=g.meshes[0];jn=np.array([g.nodes[i]['name'] for i in m['jts']]);vn=jn[m['vj']];s.am=m;lab=[]
        base=lambda n:n[:-2] if n[-2:] in('_L','_R') else n
        for n in vn[m['f'][:,0]]:
            l={'spine':'chest','ribs':'chest','shoulder':'chest','neck':'head'}.get(base(n),base(n));lab.append(side(l,n[-1]))
        lab=np.array(lab,dtype='U8');old=Glb(paint.NEW).tex;uv=(m['uv'][m['f']].mean(1)*old.shape[0]).astype(int)%old.shape[0];col=old[uv[:,1],uv[:,0]].astype(float);O=np.array(list(paint.OLDP.values()),float);K=np.array(list(paint.OLDP));kk=np.clip((col@O.T)/(O*O).sum(1),.3,1.05);cl=K[(((col[:,None]-kk[...,None]*O)**2).sum(-1)+700*(kk-1)**2).argmin(1)]
        cen=m['p'][m['f']].mean(1);ch=lab=='chest';zc=np.median(cen[ch][:,2]);s.dbg=(cen[ch],cl[ch]);lab[ch&(np.isin(cl,['rub','lav','gun','tan','white','steel'])&(cen[:,2]<zc+.02))]='pack'
        # quiet it, as Scott's borders are
        q=(lab=='pack').astype(float);w=np.unique(np.round(m['p'],4),axis=0,return_inverse=True)[1].ravel()[m['f']]
        for _ in range(10):
            a=np.zeros(w.max()+1);d=np.zeros(w.max()+1);[np.add.at(a,w[:,i],q) for i in range(3)];[np.add.at(d,w[:,i],1) for i in range(3)];q2=(a/np.maximum(d,1))[w].mean(1);q=np.where(ch,(q2>.5)*1.,q)
        for sg in(1,-1):
            v=cen-np.array([.28*sg,1.69,-.24]);q[ch&(np.hypot(v[:,1],v[:,2])<.30)&(np.abs(v[:,0])<.12)&~np.isin(cl,['pale','blue'])]=1
        from scipy.sparse import coo_matrix;from scipy.sparse.csgraph import connected_components
        def isl(val,small):
            ii=np.where(ch&(q==val))[0];ww=w[ii];N=w.max()+1;c_=coo_matrix((np.ones(2*len(ii)),(np.r_[ww[:,0],ww[:,1]],np.r_[ww[:,1],ww[:,2]])),(N,N));cc=connected_components(c_,False)[1][ww[:,0]];n_=np.bincount(cc);q[ii[n_[cc]<small]]=1-val
        isl(0.,400);isl(1.,150)
        dark=~np.isin(cl,['blue','sky','white','ice','yel','flash']);pl=ch&(q==0)&np.isin(cl,['blue','sky','white']);zp=np.percentile(cen[pl][:,2],6);yt=np.percentile(cen[pl][:,1],75);print('back of the plates',zp,'top',yt)
        q[ch&dark&((cen[:,2]<zp)|((cen[:,1]>yt)&(cen[:,2]<zp+.15)))]=1;isl(0.,400)
        lab[ch]=np.where(q[ch]>.5,'pack','chest');s.alab=lab;print('pack faces',(lab=='pack').sum(),'chest',(lab=='chest').sum())
        s.jn=jn;s.names=[n['name'] for n in g.nodes]
        o=[];go=lambda n:(o.append(n),[go(s.names[c]) for c in g.nodes[g.idx[n]].get('children',[])]);go('hips');s.order=[n for n in o if n in jn or any(True for _ in[0])]
        s.G1=s.armour_fk(s.We,np.zeros(3));s.G0=s.armour_fk(s.W0,np.zeros(3),raw=True)
        s.ref={}
        for q in s.sc.parts:q['grp']=np.array([side(l,q['side']) for l in q['m']['fj']]) if q.get('side',' ')!=' ' else q['m']['fj'].copy()
    def spin(s,n,A,B,u):
        """turn from A to B, always the same way round for one part"""
        q=quat(B@A.T);
        if n not in s.ref:s.ref[n]=q if q[3]>=0 else -q
        if q@s.ref[n]<0:q=-q
        a=np.arccos(np.clip(q[3],-1,1));v=q[:3]/max(np.sin(a),1e-9);t=2*a*u;K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return (np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K)@A
    # ---- the rider's skeleton: from the seat to the stance in one move, hips fixed over the ground
    def body(s,k):
        x=s.x;r=x.cy.r;e,a=ease(*STAND,k),ease(*ARMS,k);L={n:[v.copy() for v in q] for n,q in s.L0.items()}
        for n in L:
            u=a if n.startswith(('upper_arm','lower_arm','hand','shoulder')) else e;L[n][0]=s.L0[n][0]*(1-u)+s.St[n][0]*u;L[n][1]=slerp(s.L0[n][1],s.St[n][1],u)
        W=r.world(L);h=W[r.idx['hips']][:3,3].copy();y=s.h0[1]+(RISE-s.h0[1])*e;d=np.array([s.h0[0],y,s.h0[2]])-h;out={}
        for i,M in W.items():M=M.copy();M[:3,3]+=d;out[i]=M
        return out,e
    def armour_fk(s,W,shift,raw=False):
        x=s.x;g=x.n;r=x.cy.r;G={}
        for n in s.order:
            rn=n.replace('kneecap','lower_leg')
            if rn not in r.idx:continue
            rot=W[r.idx[rn]][:3,:3]@s.We[r.idx[rn]][:3,:3].T@x.Wn[g.idx[n]][:3,:3]
            if n=='hips':at=x.Wn[g.idx[n]][:3,3]+W[r.idx['hips']][:3,3]-s.We[r.idx['hips']][:3,3]+shift
            else:P=G[s.names[g.par[g.idx[n]]]];at=P[:3,3]+P[:3,:3]@x.Ln[n][0]
            M=np.eye(4);M[:3,:3]=rot;M[:3,3]=at;G[n]=M
        return G
    def armour(s,W,e):
        """the armour's skeleton on that body; its boots go from the pegs to the ground in one move and stay there"""
        G=s.armour_fk(W,np.zeros(3))
        for sd in'LR':
            a,b,c,kc=('upper_leg_'+sd,'lower_leg_'+sd,'foot_'+sd,'kneecap_'+sd);goal=s.G0[c][:3,3]*(1-e)+(s.G1[c][:3,3]+s.off)*e
            S,E,H=(G[n][:3,3].copy() for n in(a,b,c));la,lb=np.linalg.norm(E-S),np.linalg.norm(H-E);d=goal-S;far=np.linalg.norm(d);D=min(far,(la+lb)*.999);u=d/far;o=(E-S)-u*((E-S)@u);o/=np.linalg.norm(o);al=(la*la-lb*lb+D*D)/(2*D);E2=S+u*al+o*np.sqrt(max(0,la*la-al*al));H2=S+u*D
            G[a][:3,:3]=least(E-S,E2-S)@G[a][:3,:3];R=least(H-E,H2-E2)
            for n in(b,kc):G[n][:3,:3]=R@G[n][:3,:3];G[n][:3,3]=E2
            G[c][:3,3]=H2;s.short=far-la-lb
        return G
    def parts(s,k):
        x=s.x;r=x.cy.r;W,e=s.body(k);s.W=W;G=s.armour(W,e);s.AG=G;out=[]
        # the bike
        kc=.20*ease(.0,.45,k);LB=x.old(kc)[0] if kc>0 else x.old(0.)[0];BW=s.b.world(LB)
        for q in s.bp:
            n=q['n'];limb,t0,t1,arc=plan(n);grp=GROUP(limb,n);ts=T[grp]
            if k>=ts:continue
            M=BW[s.b.idx[n]]@q['ib'];c=M[:3,:3]@q['c']+M[:3,3];Ra=M[:3,:3];u=ease(t0,t1,k) if t0<1 else 0;sc=1.
            if u>0:
                ce=s.ce[n].copy();Re=s.end[n][:3,:3]
                if grp=='pack' and n not in('Part.Line024','Part.Turbina002'):
                    fr=plan(n)[3][0]>0;cw=s.ce['Wheel.Front' if fr else 'Wheel.Rear'];sc=1+(WH['r']-1)*u;ce=np.array([WH['at'][0]*(1 if fr else -1),WH['at'][1],WH['at'][2]])+(ce-cw)*WH['r']
                F,Fe=W[r.idx[limb]],s.We[r.idx[limb]];Q=F[:3,:3]@Fe[:3,:3].T;to=F[:3,3]+Q@(ce-Fe[:3,3])+(np.array([-.10 if grp[-1]=='R' else .10,0,0]) if grp[:3]=='arm' else 0);Rt=Q@Re;c=c*(1-u)+to*u+np.array(arc)*np.sin(np.pi*u);Ra=s.spin(n,Ra,Rt,u)
            out.append(dict(p=(q['p']*sc)@Ra.T+c,n=q['nn']@Ra.T,uv=q['uv'],f=q['f'],tex=s.b.tex,glow=glow(k,ts),who='bike',grp=grp,name=n))
        # the rider
        if k<max(T.values()):
            P=s.sc.pose(W,np.array([0,.02,-.08])*(1-ease(*ARMS,k)),knees={sd:(G['lower_leg_'+sd][:3,3],G['foot_'+sd][:3,3],ease(.0,T['shin_'+sd]-.02,k)) for sd in'LR'})
            for q,src in zip(P,s.sc.parts):
                for grp in np.unique(src['grp']):
                    ts=T['pack' if grp=='chest' else grp]
                    if k<ts:
                        if grp=='chest' and k>=T['chest']:F=W[s.x.cy.r.idx['chest']];q=dict(q,p=((q['p']-F[:3,3])*[.80,.92,.62]+F[:3,3]+[0,-.02,-.05]))
                        f=q['f'][src['grp']==grp];u_,i=np.unique(f,return_inverse=True);out.append(dict(p=q['p'][u_],n=q['n'][u_],uv=q['uv'][u_],f=i.reshape(-1,3),tex=q['tex'],glow=glow(k,T[grp]) if grp!='chest' or k<T['chest'] else 0.,who='rider',grp=grp,name=src['limb']))
        # the armour
        m=s.am;B=np.stack([G[n]@b if n in G else np.eye(4) for n,b in zip(s.jn,m['ib'])])
        for grp,ts in T.items():
            if k<ts:continue
            f=m['f'][s.alab==grp];u_,i=np.unique(f,return_inverse=True);j=m['vj'][u_];p=m['p'][u_].copy();v=1.10-.10*ease(0,.07,k-ts)
            if v!=1:
                for a in np.unique(j):z=j==a;c=-m['ib'][a][:3,3];p[z]=(p[z]-c)*[v,1,v]+c
            M=B[j];out.append(dict(p=np.einsum('vab,vb->va',M[:,:3,:3],p)+M[:,:3,3],n=np.einsum('vab,vb->va',M[:,:3,:3],m['n'][u_]),uv=m['uv'][u_],f=i.reshape(-1,3),tex=x.n.tex,glow=glow(k,ts),who='armour',grp=grp,name=grp))
        return out
R=1200;SS=2;AC=3.5;MID=np.array([.0,1.12,.0]);AZ,EL,DI=-40,6,9
def frame(x,S,k,AC=AC,MID=MID,AZ=AZ,EL=EL,R=R,SS=SS):
    p=x.parts(k);build(p)
    for q,o in zip(p,[bpy.data.objects['o%d'%i] for i in range(len(p))]):o.color=(q['glow'],)*3+(1,)
    d,r=camera(AZ,EL,MID,AC,1,DI);im=draw(S,d,r,ink=False);A=im[...,3]
    m=bpy.data.materials.new('glow');m.use_nodes=True;t=m.node_tree;t.nodes.clear();oi=t.nodes.new('ShaderNodeObjectInfo');e=t.nodes.new('ShaderNodeEmission');u=t.nodes.new('ShaderNodeOutputMaterial');t.links.new(oi.outputs['Color'],e.inputs[0]);t.links.new(e.outputs[0],u.inputs[0])
    V=S.view_layers[0];V.material_override=m;g=np.clip(shoot(S)[...,0],0,1)*A;full=g
    hid=[o for q,o in zip(p,[bpy.data.objects['o%d'%i] for i in range(len(p))]) if q['glow']<.02]
    if len(hid)<len(p):
        for o in hid:o.hide_render=True
        full=np.clip(shoot(S)[...,0],0,1)
        for o in hid:o.hide_render=False
    V.material_override=None
    im[...,:3]=im[...,:3]*(1-.72*g[...,None])+np.array([.86,.97,1.1])*.72*g[...,None]
    im=down(im,SS);halo=gaussian_filter(down(np.dstack([full]*3+[np.ones_like(g)]),SS)[...,0],R/85)*.5
    up=np.cross(d,r);eye=MID+d*DI;f=R/AC*DI
    def proj(P):v=P-eye;z=-(v@d);return np.stack([R/2+f*(v@r)/z,R/2-f*(v@up)/z],-1)
    sun=d*.6-r*.8+up*.8;sh=Image.new('L',(R,R),0);D=ImageDraw.Draw(sh)
    for q in p:
        P=q['p']-q['p'][:,1:2]/sun[1]*sun*.55;P[:,1]=0;Q=proj(P)
        for a in Q[q['f']][::2]:D.polygon([tuple(c) for c in a],fill=255)
    sh=np.asarray(sh.filter(ImageFilter.GaussianBlur(R/400)))/255.
    y=np.mgrid[0:R,0:R][0]/R;hz=.60;bg=np.where((y<hz)[...,None],np.array([.60,.66,.74]),np.array([.44,.46,.49])+(y[...,None]-hz)*.12)
    bg=bg*(1-.42*sh[...,None]);c=im[...,:3]+(1-im[...,3:])*bg;c=c+halo[...,None]*np.array([.5,.85,1.1])*.8
    return (srgb(c)*255+.5).astype('u1')
if __name__=='__main__':
    w,n=int(sys.argv[1]),int(sys.argv[2]);a=sys.argv[3];ks=[int(v) for v in a.split(',')] if ',' in a else list(range(int(a),110));D0='out/'+sys.argv[4];os.makedirs(D0,exist_ok=True)
    small=len(sys.argv)>5;x=Pin();rr=600 if small else R;ss_=1 if small else SS;S=setup(rr*ss_,rr*ss_)
    for i in ks[w::n]:Image.fromarray(frame(x,S,i/100,R=rr,SS=ss_)).save(D0+'/%03d.png'%i);print('K',i,flush=True)
