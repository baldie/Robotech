// node prof.cjs <json> <frame>: self and inclusive, our own functions first
const j=JSON.parse(require('fs').readFileSync(process.argv[2]));const f=+process.argv[3];const r=j.rows.find(x=>x.f===f);const p=j.profile;
const N=new Map(p.nodes.map(n=>[n.id,n])),par=new Map();for(const n of p.nodes)for(const c of n.children??[])par.set(c,n.id);
const nm=n=>`${n.callFrame.functionName||'(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber+1}:${n.callFrame.columnNumber+1}`;
let t=p.startTime;const self=new Map(),inc=new Map();let tot=0;const tl=[];
p.samples.forEach((s,i)=>{t+=p.timeDeltas[i];if(t<r.from||t>r.to)return;const d=p.timeDeltas[i]/1000;tot+=d;let n=N.get(s);self.set(nm(n),(self.get(nm(n))??0)+d);const seen=new Set();while(n){const k=nm(n);if(!seen.has(k)){seen.add(k);inc.set(k,(inc.get(k)??0)+d)}n=N.get(par.get(n.id))}});
const top=(m,k)=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,k).map(([n,v])=>v.toFixed(1)+' '+n).join('\n  ');
console.log(process.argv[2],f,'cpu',r.cpu.toFixed(1),'prof',tot.toFixed(1),'\nSELF\n  '+top(self,14)+'\nINC\n  '+[...inc].sort((a,b)=>b[1]-a[1]).filter(([n])=>!/thinEngine|^\(root|:\d+:1[56]?$|_run|fastForward|evaluate/.test(n)).slice(0,42).map(([n,v])=>v.toFixed(1)+' '+n).join('\n  '));
