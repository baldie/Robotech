// who.cjs <r.json> <frame> <fn>: inclusive ms of each caller chain (3 up) reaching fn in that frame
const j=JSON.parse(require('fs').readFileSync(process.argv[2])),fr=j.rows.find(r=>r.f==process.argv[3]),fn=process.argv[4];
const p=j.profile,N=new Map(p.nodes.map(n=>[n.id,n])),par=new Map();for(const n of p.nodes)for(const c of n.children??[])par.set(c,n.id);
let t=p.startTime;const m=new Map();
p.samples.forEach((s,i)=>{t+=p.timeDeltas[i];if(t<fr.from||t>fr.to)return;let id=s,ch=[];while(id){const n=N.get(id);ch.push(n.callFrame.functionName+':'+(n.callFrame.lineNumber+1));id=par.get(id)}
const k=ch.findLastIndex(x=>x.startsWith(fn+':'));if(k<0)return;const key=ch.slice(k,k+6).join(' < ');m.set(key,(m.get(key)??0)+p.timeDeltas[i]/1000)});
for(const [k,v] of [...m].sort((a,b)=>b[1]-a[1]).slice(0,8))console.log(v.toFixed(1),k);
