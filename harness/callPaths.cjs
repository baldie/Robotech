// callers.cjs <run.json> <from> <to> <fnName>: who calls it, ms a frame (Mach E58)
const d=JSON.parse(require('fs').readFileSync(process.argv[2]));const [a,b,f]=[+process.argv[3],+process.argv[4],process.argv[5]];
const p=d.profile,N=new Map(p.nodes.map(n=>[n.id,n])),par=new Map();for(const n of p.nodes)for(const c of n.children??[])par.set(c,n.id);
const R=d.rows.filter(r=>r.f>=a&&r.f<=b);let t=p.startTime,i=0;const m=new Map();
p.samples.forEach((s,k)=>{t+=p.timeDeltas[k];while(i<R.length&&t>R[i].to)i++;if(i>=R.length||t<R[i].from)return;let n=N.get(s),path=[];while(n){path.push(`${n.callFrame.functionName||'(anon)'}:${n.callFrame.lineNumber+1}`);n=N.get(par.get(n.id))}let j=-1;path.forEach((q,x)=>{if(q.startsWith(f+':'))j=x});if(j<0)return;const q=path.slice(j,j+9).join(' < ');m.set(q,(m.get(q)??0)+p.timeDeltas[k]/1000/R.length)});
for(const [q,v] of [...m].sort((x,y)=>y[1]-x[1]).slice(0,10))console.log(v.toFixed(2),q);
