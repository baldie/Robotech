// agg.cjs <run.json> <fromFrame> <toFrame>: mean ms a frame by function, inclusive and self (Mach E58)
const d=JSON.parse(require('fs').readFileSync(process.argv[2]));const [a,b]=[+process.argv[3],+process.argv[4]];
const p=d.profile,N=new Map(p.nodes.map(n=>[n.id,n])),par=new Map();for(const n of p.nodes)for(const c of n.children??[])par.set(c,n.id);
const R=d.rows.filter(r=>r.f>=a&&r.f<=b);let t=p.startTime,i=0;const self=new Map(),inc=new Map();
const nm=n=>`${n.callFrame.functionName||'(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber+1}`;
p.samples.forEach((s,k)=>{t+=p.timeDeltas[k];while(i<R.length&&t>R[i].to)i++;if(i>=R.length||t<R[i].from)return;let n=N.get(s);const w=p.timeDeltas[k]/1000/R.length;self.set(nm(n),(self.get(nm(n))??0)+w);const seen=new Set();while(n){const q=nm(n);if(!seen.has(q)){seen.add(q);inc.set(q,(inc.get(q)??0)+w)}n=N.get(par.get(n.id))}});
const c=R.map(r=>r.cpu).sort((x,y)=>x-y);console.log(`frames ${R.length} cpu p50 ${c[c.length>>1].toFixed(1)} p95 ${c[Math.floor(c.length*.95)].toFixed(1)} max ${c.at(-1).toFixed(1)}`);
const top=(m,k)=>[...m].sort((x,y)=>y[1]-x[1]).slice(0,k).map(([n,v])=>v.toFixed(2)+' '+n).join('\n  ');
console.log('self\n  '+top(self,22));console.log('inc\n  '+top(inc,75));
