// node phase.cjs <json> <phase> [n] [from] [to]: ms a frame in a phase, by function: inclusive and self (Mach E56)
const fs=require('fs');const [,,f,ph,n=40,A=0,B=1e9]=process.argv;const j=JSON.parse(fs.readFileSync(f));const p=j.profile;
const R=j.rows.filter(r=>r.phase===ph&&r.f>=A&&r.f<=B);const N=new Map(p.nodes.map(n=>[n.id,n])),par=new Map();for(const n of p.nodes)for(const c of n.children??[])par.set(c,n.id);
const nm=n=>`${n.callFrame.functionName||'(anon)'} ${n.callFrame.url.split('/').pop().replace(/-[\w-]{8}\.js$/,'')}:${n.callFrame.lineNumber+1}`;
let t=p.startTime,i=0;const inc={},self={};let tot=0;p.samples.forEach((s,k)=>{const d=p.timeDeltas[k]/1000;t+=p.timeDeltas[k];while(i<R.length&&t>R[i].to)i++;if(i>=R.length||t<R[i].from)return;let x=N.get(s);const a=nm(x);if(a.startsWith('(idle')||a.startsWith('(program'))return;tot+=d;self[a]=(self[a]??0)+d;const seen=new Set();while(x){const q=nm(x);if(!seen.has(q)){seen.add(q);inc[q]=(inc[q]??0)+d}x=N.get(par.get(x.id))}});
const top=o=>Object.entries(o).filter(([k])=>!k.startsWith('(root')).sort((a,b)=>b[1]-a[1]).slice(0,+n).map(([k,v])=>`${(v/R.length).toFixed(2)}  ${k}`);
const I=top(inc),Z=top(self);console.log(f.split('/').pop(),ph,'frames',R.length,'js ms/frame',(tot/R.length).toFixed(2));for(let k=0;k<n;k++)console.log((I[k]??'').padEnd(72).slice(0,72),'|',Z[k]??'');
